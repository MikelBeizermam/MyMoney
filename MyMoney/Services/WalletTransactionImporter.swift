import Foundation
import SwiftData
import Supabase

extension Notification.Name {
    /// Posted after a Wallet payment was recorded, so a running app can sync right away.
    static let walletTransactionLogged = Notification.Name("MyMoney.walletTransactionLogged")
}

/// Records an Apple Pay payment reported by the Shortcuts "Wallet" (Transaction) automation.
///
/// Runs without any UI (the App Intent may launch the app in the background):
/// 1. The row is saved to SwiftData first, so nothing is lost when offline.
/// 2. Then it is pushed straight to Supabase with the stored session. The supabase-swift
///    keychain item is `AfterFirstUnlock`, so this also works while the phone is locked.
/// 3. If the push fails, the row stays `needsSync` and the regular sync uploads it later.
@MainActor
enum WalletTransactionImporter {

    enum Outcome {
        /// Saved and already in the cloud.
        case synced(Transaction)
        /// Saved on the device; will be uploaded on the next sync.
        case savedLocally(Transaction)
        /// The same payment was already recorded a moment ago.
        case duplicate(Transaction)

        var summary: String {
            switch self {
            case .synced(let t):       return "נרשם ב-MyMoney: \(Self.describe(t))"
            case .savedLocally(let t): return "נשמר במכשיר ויסונכרן בהמשך: \(Self.describe(t))"
            case .duplicate(let t):    return "העסקה כבר נרשמה: \(Self.describe(t))"
            }
        }

        private static func describe(_ t: Transaction) -> String {
            let amount = t.amount > 0 ? String(format: "₪%.2f", t.amount) : "סכום חסר"
            return "\(amount) · \(t.merchant)"
        }
    }

    /// The same amount at the same merchant within this window is treated as one payment
    /// (automations occasionally fire twice).
    static let duplicateWindow: TimeInterval = 180

    static func log(
        amountText: String,
        merchant rawMerchant: String,
        cardName: String,
        context: ModelContext? = nil
    ) async -> Outcome {
        let context = context ?? LocalStore.container.mainContext
        let amount = AmountParser.parse(amountText)
        let merchant = rawMerchant.trimmed.nilIfEmpty ?? "עסקה"
        let card = CardType.matching(walletName: cardName)

        if let amount, let existing = recentDuplicate(amount: amount, merchant: merchant, context: context) {
            return .duplicate(existing)
        }

        // Never drop a payment: if Wallet sent an empty amount, save it and ask for a fix.
        var notes: [String] = []
        if amount == nil { notes.append("הסכום לא התקבל מ-Wallet. צריך לעדכן אותו ידנית.") }
        if card == nil, let name = cardName.trimmed.nilIfEmpty { notes.append("כרטיס ב-Wallet: \(name)") }

        let transaction = Transaction(
            amount: amount ?? 0,
            merchant: merchant,
            category: CategoryClassifier.classify(merchant),
            card: card ?? .isracard,
            notes: notes.joined(separator: "\n")
        )
        context.insert(transaction)
        try? context.save()

        let pushed = await push(transaction, context: context)
        NotificationCenter.default.post(name: .walletTransactionLogged, object: nil)
        return pushed ? .synced(transaction) : .savedLocally(transaction)
    }

    // MARK: - Private

    private static func recentDuplicate(amount: Double, merchant: String, context: ModelContext) -> Transaction? {
        let since = Date.now.addingTimeInterval(-duplicateWindow)
        let descriptor = FetchDescriptor<Transaction>(predicate: #Predicate { $0.date >= since && $0.deletedAt == nil })
        let recent = (try? context.fetch(descriptor)) ?? []
        return recent.first { abs($0.amount - amount) < 0.005 && $0.merchant == merchant }
    }

    /// Uploads one row. Returns `false` when signed out, offline or too slow –
    /// the row then stays `needsSync` (and, if signed out, is claimed on the next login).
    private static func push(_ transaction: Transaction, context: ModelContext) async -> Bool {
        guard AppConfig.isConfigured else { return false }
        let sentVersion = transaction.updatedAt
        do {
            let session = try await withTimeout(seconds: 8) {
                try await SupabaseService.client.auth.session
            }
            transaction.userId = session.user.id
            let payload = TransactionDTO(transaction, userId: session.user.id)
            try await withTimeout(seconds: 8) {
                _ = try await SupabaseService.client.from("transactions").upsert(payload).execute()
            }
            if transaction.updatedAt == sentVersion { transaction.needsSync = false }
            try? context.save()
            return true
        } catch {
            try? context.save()
            return false
        }
    }
}

/// One SwiftData container per process, shared by the UI and by App Intents
/// (which can run in the background before any scene exists).
@MainActor
enum LocalStore {
    static let container: ModelContainer = {
        do {
            return try ModelContainer(for: Transaction.self, SavingsGoal.self)
        } catch {
            fatalError("Could not open the local database: \(error)")
        }
    }()
}

// MARK: - Parsing helpers

/// Parses the amount Shortcuts passes for a Wallet transaction. Depending on iOS version and
/// region it arrives as a number or as text: "45.9", "₪45.90", "45,90 ₪", "1,234.50".
enum AmountParser {
    static func parse(_ text: String) -> Double? {
        var s = String(text.filter { ($0.isASCII && $0.isNumber) || $0 == "." || $0 == "," })
        guard s.contains(where: \.isNumber) else { return nil }

        let lastDot = s.lastIndex(of: ".")
        let lastComma = s.lastIndex(of: ",")
        switch (lastDot, lastComma) {
        case let (dot?, comma?):
            // Both present: the one that comes last is the decimal separator.
            if dot > comma {
                s.removeAll { $0 == "," }
            } else {
                s.removeAll { $0 == "." }
                s = s.replacingOccurrences(of: ",", with: ".")
            }
        case let (nil, comma?):
            // Only commas: "45,90" is a decimal, "1,234" is thousands.
            let decimals = s.distance(from: comma, to: s.endIndex) - 1
            if s.filter({ $0 == "," }).count == 1 && (1...2).contains(decimals) {
                s = s.replacingOccurrences(of: ",", with: ".")
            } else {
                s.removeAll { $0 == "," }
            }
        case (_?, nil):
            // Only dots: several of them can only be thousands separators.
            if s.filter({ $0 == "." }).count > 1 { s.removeAll { $0 == "." } }
        case (nil, nil):
            break
        }

        guard let value = Double(s), value > 0 else { return nil }
        return (value * 100).rounded() / 100
    }
}

extension CardType {
    /// Maps the card name shown in Wallet (as set by the bank or the user) to a card in the app.
    /// Returns `nil` for cards the app doesn't know yet.
    static func matching(walletName name: String) -> CardType? {
        let n = name.lowercased()
        if n.contains("כאל") || n.range(of: #"\bcal\b"#, options: .regularExpression) != nil {
            return .cal
        }
        let isracard = ["ישראכרט", "ישראכארט", "isracard", "אמריקן אקספרס", "american express", "amex"]
        if isracard.contains(where: { n.contains($0) }) {
            return .isracard
        }
        return nil
    }
}

private extension String {
    var trimmed: String { trimmingCharacters(in: .whitespacesAndNewlines) }
    var nilIfEmpty: String? { isEmpty ? nil : self }
}

// MARK: - Timeout

private struct TimeoutError: Error {}

/// Background intents have a limited time budget, so network calls must not hang.
private func withTimeout<T: Sendable>(
    seconds: Double,
    _ operation: @escaping @Sendable () async throws -> T
) async throws -> T {
    try await withThrowingTaskGroup(of: T.self) { group in
        group.addTask { try await operation() }
        group.addTask {
            try await Task.sleep(for: .seconds(seconds))
            throw TimeoutError()
        }
        defer { group.cancelAll() }
        guard let result = try await group.next() else { throw TimeoutError() }
        return result
    }
}
