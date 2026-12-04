import AppIntents
import Foundation

/// Shortcuts action "רישום עסקה מ-Wallet".
///
/// Meant to be run by a personal automation with the **Wallet** trigger (called
/// **Transaction** before iOS 26), so every Apple Pay tap is recorded in the background
/// without opening the app. Map the automation's Shortcut Input fields:
/// Amount → סכום, Merchant → בית עסק, Card → כרטיס.
///
/// All parameters are optional on purpose: a required parameter that arrives empty would make
/// Shortcuts stop and ask for a value, and a background automation can't answer that.
struct LogWalletTransactionIntent: AppIntent {
    static var title: LocalizedStringResource = "רישום עסקה מ-Wallet"
    static var description = IntentDescription(
        "רושם ב-MyMoney תשלום שבוצע עם Apple Pay, ברקע ובלי לפתוח את האפליקציה. מיועד לאוטומציה מסוג Wallet באפליקציית קיצורים."
    )
    static var openAppWhenRun = false

    @Parameter(title: "סכום")
    var amount: String?

    @Parameter(title: "בית עסק")
    var merchant: String?

    @Parameter(title: "כרטיס")
    var cardName: String?

    static var parameterSummary: some ParameterSummary {
        Summary("רשום \(\.$amount) ב-\(\.$merchant) בכרטיס \(\.$cardName)")
    }

    @MainActor
    func perform() async throws -> some IntentResult & ProvidesDialog {
        let outcome = await WalletTransactionImporter.log(
            amountText: amount ?? "",
            merchant: merchant ?? "",
            cardName: cardName ?? ""
        )
        return .result(dialog: "\(outcome.summary)")
    }
}
