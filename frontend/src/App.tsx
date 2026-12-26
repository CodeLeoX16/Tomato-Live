import { useCallback, useEffect, useState } from "react";
import { TopUtilityBar } from "./components/layout/TopUtilityBar";
import { ActivityDrawer } from "./components/layout/ActivityDrawer";
import { OrderComposer } from "./components/customer/OrderComposer";
import { TrackingCard } from "./components/customer/TrackingCard";
import { SupportPanel } from "./components/customer/SupportPanel";
import { KitchenQueue } from "./components/restaurant/KitchenQueue";
import { PingControls } from "./components/rider/PingControls";
import { OfferInbox } from "./components/rider/OfferInbox";
import { useOrderStream } from "./hooks/useOrderStream";
import { useRiderHeartbeat } from "./hooks/useRiderHeartbeat";
import { api } from "./lib/api";
import { formatClock } from "./lib/format";
import type {
  EvalActors,
  LogEntry,
  OrderDTO,
  OrderStatus,
  RiderOfferDTO,
  RoleTab,
  SupportResponse,
} from "./types/tomato";

export default function App() {
  const [role, setRole] = useState<RoleTab>("customer");
  const [apiHealthy, setApiHealthy] = useState<boolean | null>(null);
  const [actors, setActors] = useState<EvalActors | null>(null);
  const [seeding, setSeeding] = useState(false);

  const [order, setOrder] = useState<OrderDTO | null>(null);
  const [creatingOrder, setCreatingOrder] = useState(false);
  const [payingOrder, setPayingOrder] = useState(false);
  const [transitioning, setTransitioning] = useState(false);

  const [offers, setOffers] = useState<RiderOfferDTO[]>([]);
  const [loadingOffers, setLoadingOffers] = useState(false);
  const [acceptingId, setAcceptingId] = useState<string | null>(null);
  const [heartbeatEnabled, setHeartbeatEnabled] = useState(false);

  const [supportLoading, setSupportLoading] = useState(false);
  const [supportResponse, setSupportResponse] = useState<SupportResponse | null>(null);

  const [logOpen, setLogOpen] = useState(false);
  const [logs, setLogs] = useState<LogEntry[]>([]);

  const addLog = useCallback((kind: LogEntry["kind"], title: string, detail?: string) => {
    setLogs((prev) => [
      { id: crypto.randomUUID(), time: formatClock(), kind, title, detail },
      ...prev.slice(0, 79),
    ]);
  }, []);

  const primaryCustomer = actors?.customers[0] ?? null;
  const primaryRestaurant = actors?.restaurants[0] ?? null;
  const primaryRider = actors?.riders[0] ?? null;
  const handleStreamLog = useCallback(
    (title: string, detail?: string) => addLog("SSE", title, detail),
    [addLog]
  );

  useEffect(() => {
    api
      .health()
      .then(() => {
        setApiHealthy(true);
        addLog("HTTP", "GET /health", "ok");
      })
      .catch((err) => {
        setApiHealthy(false);
        addLog("ERROR", "Health check failed", err instanceof Error ? err.message : undefined);
      });
  }, [addLog]);

  const stream = useOrderStream({
    orderId: order?.id,
    token: primaryCustomer?.token,
    initialStatus: order?.status,
    initialPaymentStatus: order?.paymentStatus,
    initialEta: order?.etaMinutes,
    initialRiderId: order?.riderId,
    onLog: handleStreamLog,
  });

  const heartbeat = useRiderHeartbeat({
    riderId: primaryRider?.id,
    token: primaryRider?.token,
    enabled: heartbeatEnabled,
    onPing: (pt, tick) =>
      addLog("HTTP", `POST rider location (#${tick})`, `${pt.lat.toFixed(4)}, ${pt.lng.toFixed(4)}`),
    onError: (msg) => addLog("ERROR", "Location ping failed", msg),
  });

  const handleSeedActors = async () => {
    setSeeding(true);
    try {
      const seeded = await api.seedActors();
      setActors(seeded);
      setOrder(null);
      setOffers([]);
      setSupportResponse(null);
      setHeartbeatEnabled(true);
      addLog("HTTP", "POST /api/eval/actors", `${seeded.riders.length} riders seeded`);
    } catch (err) {
      addLog("ERROR", "Seed failed", err instanceof Error ? err.message : undefined);
    } finally {
      setSeeding(false);
    }
  };

  const handleCreateOrder = async (itemName: string, total: number) => {
    if (!primaryCustomer || !primaryRestaurant) return;
    setCreatingOrder(true);
    try {
      const created = await api.createOrder({
        customerToken: primaryCustomer.token,
        restaurantId: primaryRestaurant.id,
        total,
        dropoffLat: 22.581,
        dropoffLng: 88.374,
        itemName,
      });
      setOrder(created);
      addLog("HTTP", "POST /api/orders", `${created.id.slice(0, 8)} · ${created.status}`);
    } catch (err) {
      addLog("ERROR", "Create order failed", err instanceof Error ? err.message : undefined);
    } finally {
      setCreatingOrder(false);
    }
  };

  const handlePayOrder = async () => {
    if (!order) return;
    setPayingOrder(true);
    try {
      const res = await api.sendPaymentWebhook(order.id, order.total);
      setOrder((prev) => (prev ? { ...prev, paymentStatus: "SUCCEEDED" } : prev));
      addLog("HTTP", "POST /api/payments/webhook", res.status);
    } catch (err) {
      addLog("ERROR", "Webhook failed", err instanceof Error ? err.message : undefined);
    } finally {
      setPayingOrder(false);
    }
  };

  const handleTransition = async (next: OrderStatus) => {
    if (!order || !primaryRestaurant) return;
    setTransitioning(true);
    try {
      const updated = await api.transitionOrder(primaryRestaurant.token, order.id, next);
      setOrder((prev) => (prev ? { ...prev, status: updated.status ?? next } : prev));
      addLog("HTTP", `POST order status -> ${next}`, order.id.slice(0, 8));
      if (next === "READY") {
        void refreshOffers();
      }
    } catch (err) {
      addLog("ERROR", `Transition ${next} failed`, err instanceof Error ? err.message : undefined);
    } finally {
      setTransitioning(false);
    }
  };

  const handleRiderTransition = async (next: OrderStatus) => {
    if (!order || !primaryRider) return;
    setTransitioning(true);
    try {
      const updated = await api.transitionOrder(primaryRider.token, order.id, next);
      setOrder((prev) => (prev ? { ...prev, status: updated.status ?? next } : prev));
      addLog("HTTP", `Rider transition -> ${next}`, order.id.slice(0, 8));
    } catch (err) {
      addLog("ERROR", `Rider transition ${next} failed`, err instanceof Error ? err.message : undefined);
    } finally {
      setTransitioning(false);
    }
  };

  const refreshOffers = useCallback(async () => {
    if (!primaryRider) return;
    setLoadingOffers(true);
    try {
      const res = await api.getRiderOffers(primaryRider.id, primaryRider.token);
      setOffers(res.offers || []);
      addLog("HTTP", "GET rider offers", `${res.offers?.length ?? 0} active`);
    } catch (err) {
      addLog("ERROR", "Fetch offers failed", err instanceof Error ? err.message : undefined);
    } finally {
      setLoadingOffers(false);
    }
  }, [primaryRider, addLog]);

  useEffect(() => {
    if (role !== "rider" || !primaryRider) return;
    void refreshOffers();
    const id = window.setInterval(() => void refreshOffers(), 2500);
    return () => window.clearInterval(id);
  }, [role, primaryRider, refreshOffers]);

  const handleAcceptOffer = async (offerId: string) => {
    if (!primaryRider) return;
    setAcceptingId(offerId);
    try {
      const res = await api.acceptOffer(primaryRider.id, offerId, primaryRider.token);
      addLog("HTTP", "POST accept offer", res.order.status);
      setOrder((prev) => (prev ? { ...prev, riderId: primaryRider.id } : prev));
      await refreshOffers();
    } catch (err) {
      addLog("ERROR", "Accept offer failed", err instanceof Error ? err.message : undefined);
    } finally {
      setAcceptingId(null);
    }
  };

  const handleAskSupport = async (question: string) => {
    if (!order || !primaryCustomer) return;
    setSupportLoading(true);
    try {
      const res = await api.askSupport(primaryCustomer.token, order.id, question);
      setSupportResponse(res);
      addLog("HTTP", "POST /api/support/ask", res.delayClassification || "answered");
    } catch (err) {
      addLog("ERROR", "Support request failed", err instanceof Error ? err.message : undefined);
    } finally {
      setSupportLoading(false);
    }
  };

  const effectiveStatus = stream.status ?? order?.status;
  const effectivePaymentStatus = stream.paymentStatus ?? order?.paymentStatus;
  const effectiveRiderId = stream.riderId ?? order?.riderId;

  return (
    <div className="min-h-screen bg-[var(--bg-paper)] text-[var(--ink-primary)]">
      <TopUtilityBar
        activeRole={role}
        onRoleChange={setRole}
        apiHealthy={apiHealthy}
        seeding={seeding}
        onSeedActors={handleSeedActors}
        logOpen={logOpen}
        onToggleLog={() => setLogOpen((v) => !v)}
        logCount={logs.length}
      />

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        {!actors && (
          <div className="mb-5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-card)] px-4 py-3 text-sm text-[var(--ink-secondary)]">
            Click <strong className="font-medium text-[var(--ink-primary)]">Seed demo actors</strong>{" "}
            in the top bar to             provision a customer, kitchen, and nearby rider.
          </div>
        )}

        {role === "customer" && (
          <div className="grid gap-5 lg:grid-cols-12">
            <div className="space-y-5 lg:col-span-5">
              <OrderComposer
                disabled={!actors}
                creating={creatingOrder}
                paying={payingOrder}
                hasUnpaidOrder={
                  Boolean(order && effectiveStatus === "PLACED") &&
                  effectivePaymentStatus !== "SUCCEEDED"
                }
                unpaidOrderTotal={order?.total}
                onCreateOrder={handleCreateOrder}
                onPayOrder={handlePayOrder}
              />
              <SupportPanel
                disabled={!order}
                loading={supportLoading}
                response={supportResponse}
                onAsk={handleAskSupport}
              />
            </div>
            <div className="lg:col-span-7">
              <TrackingCard
                order={order}
                liveStatus={stream.status}
                etaMinutes={stream.etaMinutes}
                riderId={stream.riderId}
                riderLocation={stream.riderLocation ?? (heartbeatEnabled ? heartbeat.lastPoint : null)}
                streamConnected={stream.connected}
              />
            </div>
          </div>
        )}

        {role === "restaurant" && (
          <div className="mx-auto max-w-2xl">
            <KitchenQueue
              order={order}
              liveStatus={stream.status}
              paymentSucceeded={
                stream.paymentStatus === "SUCCEEDED" || order?.paymentStatus === "SUCCEEDED"
              }
              transitioning={transitioning}
              onTransition={handleTransition}
            />
          </div>
        )}

        {role === "rider" && (
          <div className="grid gap-5 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <PingControls
                riderId={primaryRider?.id}
                capacity={primaryRider?.capacity}
                heartbeatEnabled={heartbeatEnabled}
                onToggleHeartbeat={() => setHeartbeatEnabled((v) => !v)}
                onManualPing={() => void heartbeat.sendOnce()}
                pinging={heartbeat.pinging}
                tick={heartbeat.tick}
                lastPoint={heartbeat.lastPoint}
              />
            </div>
            <div className="lg:col-span-7">
              {order &&
                effectiveRiderId === primaryRider?.id &&
                (effectiveStatus === "READY" || effectiveStatus === "PICKED_UP") && (
                  <section className="mb-5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-card)] p-5">
                    <h2 className="font-serif-display text-xl text-[var(--ink-primary)]">
                      Assigned delivery
                    </h2>
                    <p className="mt-1 text-xs text-[var(--ink-secondary)]">
                      Update this order using the assigned rider account.
                    </p>
                    <button
                      type="button"
                      disabled={transitioning}
                      onClick={() =>
                        void handleRiderTransition(
                          effectiveStatus === "READY" ? "PICKED_UP" : "DELIVERED"
                        )
                      }
                      className="mt-4 rounded-lg bg-[var(--accent-tomato)] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[var(--accent-tomato-hover)] disabled:opacity-50"
                    >
                      {transitioning
                        ? "Updating…"
                        : effectiveStatus === "READY"
                          ? "Mark picked up"
                          : "Mark delivered"}
                    </button>
                  </section>
                )}
              <OfferInbox
                offers={offers}
                loading={loadingOffers}
                acceptingId={acceptingId}
                onRefresh={() => void refreshOffers()}
                onAccept={(offerId) => void handleAcceptOffer(offerId)}
              />
            </div>
          </div>
        )}
      </main>

      <ActivityDrawer
        open={logOpen}
        onClose={() => setLogOpen(false)}
        entries={logs}
        onClear={() => setLogs([])}
      />
    </div>
  );
}