"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useTransition,
} from "react";
import { OrderPackageEditor } from "@/app/(admin)/admin/orders/components/OrderPackageEditor";
import {
  adminGetOrder,
  deleteOrder,
  updateOrderItemCourseSelections,
} from "@/lib/actions/orders";
import {
  formatDateToInputStr,
  formatLongFriendlyDateTime,
  parseStockholmDateInput,
} from "@/lib/date-utils";
import { formatPrice } from "@/lib/money";
import { getOrderStatusLabel, type OrderStatus } from "@/lib/order-status";
import { getPayMethodTxt } from "@/lib/tools";

// --- Typer ---
type OrderItemLite = {
  id: string;
  price: unknown;
  count: number;
  productId: string;
  product?: {
    name?: string | null;
    maxCourses?: number | null;
    courses?:
      | {
          courseId: string;
          courseName?: string | null;
          course?: { name?: string | null } | null;
        }[]
      | null;
  } | null;
  participant?: {
    name: string;
    email?: string | null;
    dateOfBirth?: string | Date | null;
    phone?: string | null;
    allowPhotoVideo: boolean;
  } | null;
  courseSelections?: { course: { id: string; name: string } }[] | null;
};

type StatusEventLite = {
  id: string;
  fromStatus?: OrderStatus | null;
  toStatus: OrderStatus;
  note?: string | null;
  createdAt: string | Date;
  changedByUserId: string;
  changedBy?: { email?: string | null } | null;
};

type OrderDetail = {
  id: string;
  userId: string;
  user?: {
    email?: string | null;
    role?: string | null;
    image?: string | null;
    banned?: boolean | null;
    banReason?: string | null;
    createdAt?: string | Date | null;
    details?: {
      firstName?: string | null;
      lastName?: string | null;
      phoneNumber?: string | null;
      address?: string | null;
      postalCode?: string | null;
      city?: string | null;
      dateOfBirth?: string | Date | null;
      bio?: string | null;
      allowPhotoVideo?: boolean | null;
    } | null;
  } | null;
  totalPrice: unknown;
  createdAt: string | Date;
  updatedAt: string | Date;
  status?: OrderStatus;
  orderItems?: OrderItemLite[];
  statusEvents?: StatusEventLite[];
  payMethod: number;
  note: string | null;
};

// --- Hjälpfunktioner ---
function calculateAge(dob: string | Date | null | undefined) {
  if (!dob) return null;
  const birthDate = parseStockholmDateInput(
    formatDateToInputStr(new Date(dob)),
  );
  const today = parseStockholmDateInput(formatDateToInputStr(new Date()));
  let age = today.getFullYear() - birthDate.getFullYear();
  const m = today.getMonth() - birthDate.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < birthDate.getDate())) age--;
  return age;
}

// --- Huvudkomponent ---
export default function OrderDetailsClient() {
  const router = useRouter();
  const sp = useSearchParams();
  const orderId = sp.get("orderId")?.trim() || "";

  const backToOrdersHref = useMemo(() => {
    const params = new URLSearchParams(sp.toString());
    params.delete("orderId");
    const query = params.toString();
    return query ? `/admin/orders?${query}` : "/admin/orders";
  }, [sp]);

  const [order, setOrder] = useState<OrderDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [packageSelections, setPackageSelections] = useState<
    Record<string, string[]>
  >({});
  const [savingItemId, setSavingItemId] = useState<string | null>(null);
  const [packageError, setPackageError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  // Gemensam funktion för att hämta order data och synka selections
  const fetchOrderData = useCallback(async (id: string) => {
    const data = await adminGetOrder(id);
    setOrder(data);

    const selections = Object.fromEntries(
      (data?.orderItems ?? []).map((it) => [
        it.id,
        (it.courseSelections ?? []).map((sel) => sel.course.id),
      ]),
    );
    setPackageSelections(selections);
    return data;
  }, []);

  useEffect(() => {
    if (!orderId) return;
    startTransition(async () => {
      try {
        await fetchOrderData(orderId);
        setError(null);
      } catch (e) {
        setError(
          (e as { message?: string })?.message || "Kunde inte hämta order.",
        );
      }
    });
  }, [orderId, fetchOrderData]);

  const handleDelete = async () => {
    if (
      !window.confirm(
        "Är du säker på att du vill ta bort denna order? Alla kopplade köp och bokningar raderas permanent.",
      )
    ) {
      return;
    }
    try {
      setIsDeleting(true);
      await deleteOrder(orderId);
      router.push(backToOrdersHref);
    } catch (err) {
      setIsDeleting(false);
      alert(
        (err as { message?: string })?.message || "Kunde inte ta bort order.",
      );
    }
  };

  const handleSavePackage = async (
    orderItemId: string,
    selectedOverride?: string[],
  ) => {
    const selected = selectedOverride ?? packageSelections[orderItemId] ?? [];
    setSavingItemId(orderItemId);
    setPackageError(null);

    try {
      const result = await updateOrderItemCourseSelections(
        orderItemId,
        selected,
      );
      if (!result.success) throw new Error("Kunde inte spara paketvalet.");

      await fetchOrderData(orderId);
    } catch (e) {
      setPackageError(
        (e as { message?: string })?.message ||
          "Kunde inte uppdatera paketval.",
      );
    } finally {
      setSavingItemId(null);
    }
  };

  if (!orderId)
    return (
      <InfoState
        title="Orderdetaljer"
        message="Saknar orderId i URL:en."
        backHref={backToOrdersHref}
      />
    );
  if (error)
    return (
      <InfoState
        title="Orderdetaljer"
        message={error}
        isError
        backHref={backToOrdersHref}
      />
    );
  if (!order)
    return (
      <InfoState
        title="Orderdetaljer"
        message="Hämtar order…"
        backHref={backToOrdersHref}
      />
    );

  const total = Number(order.totalPrice ?? 0);

  return (
    <div className="p-4 space-y-6 max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between border-b pb-4">
        <div>
          <h1 className="text-2xl font-bold">Order #{order.id.slice(0, 8)}</h1>
          <p className="text-sm text-muted-foreground">
            Hanterar detaljer för order och kundprofil
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleDelete}
            disabled={isDeleting}
            className="px-3 py-1.5 bg-destructive/10 text-destructive hover:bg-destructive hover:text-white border border-destructive/30 rounded text-xs font-medium transition-colors disabled:opacity-50"
          >
            {isDeleting ? "Tar bort..." : "Ta bort order"}
          </button>
          <Link
            href={backToOrdersHref}
            className="text-sm font-medium text-blue-600 hover:underline"
          >
            ← Tillbaka till listan
          </Link>
        </div>
      </div>

      {/* Grid: Sammanfattning & Profil */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <OrderSummaryCard order={order} total={total} />
        <CustomerProfileCard user={order.user} userId={order.userId} />
      </div>

      {/* Produkter */}
      <OrderItemsTable
        order={order}
        packageSelections={packageSelections}
        savingItemId={savingItemId}
        onSavePackage={handleSavePackage}
        onSelectPackage={(itemId, selected) =>
          setPackageSelections((prev) => ({ ...prev, [itemId]: selected }))
        }
      />

      {packageError && (
        <div className="rounded-md border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {packageError}
        </div>
      )}

      {/* Statushistorik */}
      <StatusHistorySection statusEvents={order.statusEvents} />
    </div>
  );
}

// --- Subkomponenter ---

function InfoState({
  title,
  message,
  backHref,
  isError,
}: {
  title: string;
  message: string;
  backHref: string;
  isError?: boolean;
}) {
  return (
    <div className="p-4 space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">{title}</h1>
        <Link
          href={backHref}
          className="underline text-blue-500 hover:text-blue-600"
        >
          Tillbaka
        </Link>
      </div>
      <p
        className={`text-sm ${isError ? "text-destructive" : "text-muted-foreground"}`}
      >
        {message}
      </p>
    </div>
  );
}

function OrderSummaryCard({
  order,
  total,
}: {
  order: OrderDetail;
  total: number;
}) {
  return (
    <div className="lg:col-span-1 space-y-4">
      <div className="bg-card border rounded-lg p-4 shadow-sm space-y-3">
        <h2 className="font-semibold border-b pb-2">Ordersammanfattning</h2>
        <div className="space-y-2 text-sm">
          <div className="flex justify-between">
            <span className="text-muted-foreground">Status:</span>
            <span className="font-bold px-2 py-0.5 bg-blue-500/10 text-blue-500 rounded text-xs uppercase">
              {getOrderStatusLabel(order.status ?? "PENDING_PAYMENT")}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted-foreground">Totalbelopp:</span>
            <span className="font-bold text-lg">{formatPrice(total)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted-foreground">Skapad:</span>
            <span>{formatDateToInputStr(new Date(order.createdAt))}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted-foreground">Uppdaterad:</span>
            <span>{formatDateToInputStr(new Date(order.updatedAt))}</span>
          </div>
          <div className="pt-2 border-t">
            <span className="text-muted-foreground block mb-1">Order ID:</span>
            <code className="text-[10px] bg-muted p-1 rounded block break-all mb-2">
              {order.id}
            </code>
          </div>
          <div>
            <span className="text-muted-foreground mb-1 block">
              Betalningsalternativ:
            </span>
            <span className="font-bold text-sm">
              {getPayMethodTxt(order.payMethod, "sv")}
            </span>
          </div>
          {order.note && (
            <div>
              <span className="text-muted-foreground mb-1 block">
                Notering:
              </span>
              <span className="text-sm">{order.note}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function CustomerProfileCard({
  user,
  userId,
}: {
  user: OrderDetail["user"];
  userId: string;
}) {
  const details = user?.details;
  return (
    <div className="lg:col-span-2 space-y-4">
      <div className="bg-card border rounded-lg p-6 shadow-sm">
        <div className="flex justify-between items-start mb-4">
          <div className="flex items-center gap-4">
            {user?.image && (
              <div className="relative w-12 h-12">
                <Image
                  src={user.image}
                  alt="Profilbild"
                  fill
                  className="rounded-full border object-cover"
                />
              </div>
            )}
            <div>
              <h2 className="text-xl font-bold">Kundprofil</h2>
              <p className="text-xs text-muted-foreground">ID: {userId}</p>
            </div>
          </div>
          <div className="flex gap-2">
            {user?.role && (
              <span className="px-2 py-1 bg-purple-500/10 text-purple-500 rounded text-[10px] font-bold uppercase">
                {user.role}
              </span>
            )}
            {user?.banned && (
              <span className="px-2 py-1 bg-red-500/10 text-red-500 rounded text-[10px] font-bold uppercase">
                Avstängd
              </span>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-sm">
          <div className="space-y-4">
            <section>
              <h3 className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-2">
                Personuppgifter
              </h3>
              <div className="space-y-1">
                <p className="text-base font-medium">
                  {details?.firstName} {details?.lastName}
                </p>
                <p className="text-muted-foreground">{user?.email}</p>
                {details?.phoneNumber && (
                  <p className="text-muted-foreground">{details.phoneNumber}</p>
                )}
                {details?.dateOfBirth && (
                  <p className="text-muted-foreground">
                    {formatDateToInputStr(new Date(details.dateOfBirth))}
                    <span className="text-muted-foreground/60 ml-1">
                      ({calculateAge(details.dateOfBirth)} år)
                    </span>
                  </p>
                )}
                <div className="pt-2">
                  {details?.allowPhotoVideo ? (
                    <span className="px-2 py-0.5 bg-emerald-500/10 text-emerald-500 rounded text-[10px] font-bold uppercase">
                      📸 Foto/Video OK
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 bg-amber-500/10 text-amber-500 rounded text-[10px] font-bold uppercase">
                      🚫 Inga foton/videos
                    </span>
                  )}
                </div>
              </div>
            </section>

            <section>
              <h3 className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-2">
                Adress
              </h3>
              <div className="text-muted-foreground">
                {details?.address ? (
                  <>
                    <p>{details.address}</p>
                    <p>
                      {details.postalCode} {details.city}
                    </p>
                  </>
                ) : (
                  <p className="italic text-muted-foreground/60">
                    Ingen adress angiven
                  </p>
                )}
              </div>
            </section>
          </div>

          <div className="space-y-4">
            <section>
              <h3 className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-2">
                Om kunden
              </h3>
              <div className="bg-muted/30 p-3 rounded border text-foreground min-h-[60px]">
                {details?.bio || (
                  <p className="italic text-muted-foreground/60">
                    Ingen bio tillgänglig
                  </p>
                )}
              </div>
            </section>

            <section>
              <h3 className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-2">
                Kontostatus
              </h3>
              <div className="space-y-1 text-xs">
                <p>
                  <span className="text-muted-foreground">Medlem sedan: </span>
                  {user?.createdAt
                    ? formatDateToInputStr(new Date(user.createdAt))
                    : "Okänt"}
                </p>
                {user?.banned && (
                  <p className="text-destructive font-medium">
                    Anledning: {user.banReason || "Ej angiven"}
                  </p>
                )}
              </div>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}

function OrderItemsTable({
  order,
  packageSelections,
  savingItemId,
  onSavePackage,
  onSelectPackage,
}: {
  order: OrderDetail;
  packageSelections: Record<string, string[]>;
  savingItemId: string | null;
  onSavePackage: (id: string, selected?: string[]) => Promise<void>;
  onSelectPackage: (id: string, selected: string[]) => void;
}) {
  const total = Number(order.totalPrice ?? 0);

  return (
    <div className="bg-card border rounded-lg shadow-sm overflow-hidden">
      <div className="bg-muted/50 px-4 py-3 border-b">
        <h2 className="font-semibold">Beställda produkter</h2>
      </div>
      <div className="overflow-x-auto">
        <table className="min-w-[640px] w-full text-sm">
          <thead>
            <tr className="text-left text-muted-foreground border-b bg-muted/20">
              <th className="px-4 py-2 font-medium">Produkt</th>
              <th className="px-4 py-2 font-medium text-right">Pris/st</th>
              <th className="px-4 py-2 font-medium text-right">Antal</th>
              <th className="px-4 py-2 font-medium text-right">Summa</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {(order.orderItems || []).map((it) => {
              const unit = Number(it.price ?? 0);
              const sum = unit * (it.count ?? 0);
              const packCourses =
                it.product?.courses?.map((c) => ({
                  courseId: c.courseId,
                  courseName: c.courseName ?? c.course?.name ?? "Okänd kurs",
                })) ?? [];

              return (
                <tr key={it.id} className="hover:bg-muted/30">
                  <td className="px-4 py-3">
                    <div className="flex flex-col">
                      <span className="font-medium text-foreground">
                        {it.product?.name ?? it.productId}
                      </span>
                      {it.participant ? (
                        <div className="flex items-center gap-1.5 mt-1">
                          <span className="text-[10px] bg-brand text-white px-1.5 py-0.5 rounded uppercase font-bold">
                            Deltagare
                          </span>
                          <span className="text-sm text-brand font-semibold">
                            {it.participant.name} (
                            {calculateAge(it.participant.dateOfBirth)} år)
                          </span>
                          <span
                            className="text-xs"
                            title={
                              it.participant.allowPhotoVideo
                                ? "Foto OK"
                                : "Inga foton"
                            }
                          >
                            {it.participant.allowPhotoVideo ? "📸" : "🚫"}
                          </span>
                        </div>
                      ) : (
                        <span className="text-xs text-muted-foreground italic mt-0.5">
                          Kund själv
                        </span>
                      )}

                      {it.product?.maxCourses != null &&
                        packCourses.length > 0 && (
                          <div className="mt-3 space-y-2 rounded-md border bg-muted/30 p-2">
                            <OrderPackageEditor
                              orderItemId={it.id}
                              productName={it.product?.name ?? it.productId}
                              maxCourses={it.product.maxCourses}
                              courses={packCourses}
                              selected={packageSelections[it.id] ?? []}
                              onSave={async (itemId, next) => {
                                onSelectPackage(itemId, next);
                                await onSavePackage(itemId, next);
                              }}
                              isSaving={savingItemId === it.id}
                              disabled={order.status === "APPROVED"}
                              readOnlyMessage="Paketvalet går inte att ändra för en godkänd order."
                            />
                          </div>
                        )}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right">{formatPrice(unit)}</td>
                  <td className="px-4 py-3 text-right">{it.count}</td>
                  <td className="px-4 py-3 text-right font-semibold">
                    {formatPrice(sum)}
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="bg-muted/50 font-bold">
              <td colSpan={3} className="px-4 py-3 text-right">
                Totalt att betala
              </td>
              <td className="px-4 py-3 text-right text-lg">
                {formatPrice(total)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}

function StatusHistorySection({
  statusEvents,
}: {
  statusEvents?: StatusEventLite[];
}) {
  const events = statusEvents ?? [];
  return (
    <div className="bg-card border rounded-lg shadow-sm overflow-hidden">
      <div className="bg-muted/50 px-4 py-3 border-b">
        <h2 className="font-semibold">Statushistorik & Logg</h2>
      </div>
      <div className="divide-y">
        {events.length === 0 ? (
          <div className="p-4 text-sm text-muted-foreground italic">
            Inga statusändringar har loggats för denna order.
          </div>
        ) : (
          events.map((ev) => (
            <div
              key={ev.id}
              className="p-4 text-sm flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-muted/30"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="font-medium text-muted-foreground">
                    {ev.fromStatus
                      ? getOrderStatusLabel(ev.fromStatus)
                      : "Order skapad"}
                  </span>
                  <span className="text-muted-foreground/40">→</span>
                  <span className="font-bold text-blue-500">
                    {getOrderStatusLabel(ev.toStatus)}
                  </span>
                </div>
                {ev.note && (
                  <div className="text-foreground bg-blue-500/10 p-2 rounded border border-blue-500/20 text-xs">
                    {ev.note}
                  </div>
                )}
              </div>
              <div className="text-right shrink-0">
                <div className="font-medium">
                  {formatLongFriendlyDateTime(new Date(ev.createdAt))}
                </div>
                <div className="text-xs text-muted-foreground">
                  Ändrad av: {ev.changedBy?.email ?? ev.changedByUserId}
                </div>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
