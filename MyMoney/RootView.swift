import SwiftUI
import SwiftData

/// Decides between the login flow and the main app, wires auth to sync,
/// and handles every `mymoney://` deep link.
struct RootView: View {
    @Environment(AuthManager.self) private var auth
    @Environment(SyncService.self) private var sync
    @Environment(AppLock.self) private var lock
    @Environment(\.modelContext) private var modelContext
    @Environment(\.scenePhase) private var scenePhase

    @State private var selectedTab = 0
    /// A Shortcut "add transaction" link that arrived while signed out – applied after login.
    @State private var pendingAddURL: URL?
    @State private var linkError: String?

    var body: some View {
        @Bindable var auth = auth

        Group {
            switch auth.phase {
            case .loading:
                SplashView()
            case .signedOut:
                LoginView()
            case .signedIn:
                ContentView(selectedTab: $selectedTab)
            }
        }
        .overlay {
            // Covers the app while locked, and hides balances in the app switcher.
            if auth.phase == .signedIn && lock.isEnabled && (lock.isLocked || scenePhase != .active) {
                LockView()
            }
        }
        .animation(.easeInOut(duration: 0.25), value: auth.phase)
        .task { auth.start() }
        .onChange(of: auth.userId, initial: true) { _, newId in
            Task {
                if let newId {
                    await sync.activate(userId: newId)
                    if let url = pendingAddURL {
                        pendingAddURL = nil
                        addTransaction(from: url)
                    }
                } else if auth.phase == .signedOut {
                    sync.deactivate()
                    lock.reset()
                }
            }
        }
        .onChange(of: scenePhase) { _, phase in
            if phase == .active { sync.requestSync() }
            if phase == .background { lock.lockIfNeeded() }
        }
        .onOpenURL(perform: handleDeepLink)
        .onReceive(NotificationCenter.default.publisher(for: .walletTransactionLogged)) { _ in
            // The Wallet automation saved a payment; upload it now if its own push failed.
            sync.requestSync()
        }
        .sheet(isPresented: $auth.isRecoveringPassword) {
            NewPasswordView(context: .recovery)
        }
        .alert("הקישור לא תקין", isPresented: Binding(get: { linkError != nil }, set: { if !$0 { linkError = nil } })) {
            Button("אישור", role: .cancel) {}
        } message: {
            Text(linkError ?? "")
        }
    }

    // MARK: - Deep links

    private func handleDeepLink(_ url: URL) {
        guard url.scheme == "mymoney" else { return }
        switch url.host {
        case "auth-callback":
            Task { linkError = await auth.handleAuthCallback(url) }
        case "add":
            if auth.phase == .signedIn {
                addTransaction(from: url)
            } else {
                pendingAddURL = url
            }
        default:
            break
        }
    }

    /// Legacy link (opens the app). The background App Intent `LogWalletTransactionIntent` replaces it.
    /// Receives: mymoney://add?amount=150&merchant=שופרסל&card=cal
    private func addTransaction(from url: URL) {
        let params = URLComponents(url: url, resolvingAgainstBaseURL: false)?
            .queryItems?
            .reduce(into: [String: String]()) { $0[$1.name] = $1.value } ?? [:]

        guard let amount = AmountParser.parse(params["amount"] ?? "") else { return }

        let merchant = params["merchant"]?.removingPercentEncoding ?? "עסקה"
        let card = CardType.matching(walletName: params["card"] ?? "") ?? .isracard
        let category = CategoryClassifier.classify(merchant)

        let transaction = Transaction(amount: amount, merchant: merchant, category: category, card: card)
        transaction.userId = auth.userId
        modelContext.insert(transaction)
        sync.requestSync()

        selectedTab = 0
    }
}

private struct SplashView: View {
    var body: some View {
        ZStack {
            Color.appBackground.ignoresSafeArea()
            ProgressView().tint(.accentGreen)
        }
        .preferredColorScheme(.dark)
    }
}
