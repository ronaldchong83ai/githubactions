import StoreKit

/// The one-time "Unlimited battles" unlock (non-consumable). StoreKit checks
/// Apple's signature on the device, so no server is involved.
@MainActor
final class Store {
    static let productID = "org.duckdns.spacebattleships.unlimited"

    var onChange: ((Bool) -> Void)?
    private var product: Product?
    private var updates: Task<Void, Never>?

    /// Purchases that finish outside buy(): Ask to Buy approvals, other devices, refunds.
    func listen() {
        updates = Task { [weak self] in
            for await result in Transaction.updates {
                guard case .verified(let transaction) = result else { continue }
                await transaction.finish()
                guard let self else { return }
                self.onChange?(await self.owned())
            }
        }
    }

    func owned() async -> Bool {
        for await result in Transaction.currentEntitlements {
            if case .verified(let transaction) = result,
               transaction.productID == Self.productID, transaction.revocationDate == nil { return true }
        }
        return false
    }

    /// { owned, price } — price is missing when the App Store has no such product right now.
    func describe() async -> [String: Any] {
        if product == nil { product = try? await Product.products(for: [Self.productID]).first }
        var info: [String: Any] = ["owned": await owned()]
        if let product { info["price"] = product.displayPrice }
        #if DEBUG
        // the simulator has no App Store account; show the purchase panel anyway
        if let price = ProcessInfo.processInfo.environment["SB_PRICE"] { info["price"] = price }
        #endif
        return info
    }

    /// "ok" | "pending" | "cancelled" | "error"
    func buy() async -> String {
        guard let product else { return "error" }
        do {
            switch try await product.purchase() {
            case .success(.verified(let transaction)):
                await transaction.finish()
                return "ok"
            case .success(.unverified): return "error"
            case .pending: return "pending"
            case .userCancelled: return "cancelled"
            @unknown default: return "error"
            }
        } catch {
            return "error"
        }
    }

    func restore() async -> Bool {
        if await owned() { return true }
        try? await AppStore.sync()
        return await owned()
    }
}
