import { FormEvent, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Loader2,
  Minus,
  Plus,
  Search,
  Ticket,
  XCircle,
} from 'lucide-react';
import {
  BookingItem,
  BookingRecord,
  CanteenState,
  CrowdLevel,
  MealSlot,
  MenuCategory,
  MenuItem,
  MessStatus,
} from '../types/mess';
import {
  createStudentBooking,
  updateBookingStatus,
} from '../lib/messService';
import { StatusIndicator } from './StatusIndicator';
import { SmartMealFinder } from './SmartMealFinder';

interface StudentViewProps {
  canteen: CanteenState | null;
  bookings: BookingRecord[];
  loading: boolean;
  firestoreError: string | null;
  onRetryConnection: () => void;
}

type CategoryFilter = 'All' | MenuCategory;

const LOCAL_BOOKING_KEY = 'nmiet_canteen_my_booking_ids';

function getStoredBookingIds(): string[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_BOOKING_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

function saveStoredBookingId(id: string) {
  try {
    const existing = getStoredBookingIds();
    const next = [id, ...existing.filter((x) => x !== id)].slice(0, 15);
    window.localStorage.setItem(LOCAL_BOOKING_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
}

function formatUpdatedTime(iso?: string): string {
  if (!iso) return 'Live now';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Live now';
  const diffMins = Math.max(0, Math.round((Date.now() - date.getTime()) / 60000));
  if (diffMins < 1) return 'Updated just now';
  if (diffMins < 60) return `Updated ${diffMins}m ago`;
  return `Updated ${date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
}

export function StudentView({
  canteen,
  bookings,
  loading,
  firestoreError,
  onRetryConnection,
}: StudentViewProps) {
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('All');
  const [searchText, setSearchText] = useState('');
  const [bannerImgFailed, setBannerImgFailed] = useState(false);

  // Booking cart state
  const [cart, setCart] = useState<Record<string, number>>({});
  const [seatsBooked, setSeatsBooked] = useState<number>(1);
  const [mealSlot, setMealSlot] = useState<MealSlot>('Lunch');
  const [studentName, setStudentName] = useState('');
  const [studentRollNo, setStudentRollNo] = useState('');
  const [submittingBooking, setSubmittingBooking] = useState(false);
  const [bookingError, setBookingError] = useState<string | null>(null);
  const [latestToken, setLatestToken] = useState<BookingRecord | null>(null);
  const [myBookingIds, setMyBookingIds] = useState<string[]>(() =>
    getStoredBookingIds()
  );

  const filteredItems = useMemo(() => {
    if (!canteen) return [];
    const q = searchText.trim().toLowerCase();
    return canteen.menuItems.filter((item) => {
      if (categoryFilter !== 'All' && item.category !== categoryFilter) {
        return false;
      }
      if (q && !item.name.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [canteen, categoryFilter, searchText]);

  const selectedBookingItems: BookingItem[] = useMemo(() => {
    if (!canteen) return [];
    const list: BookingItem[] = [];
    for (const item of canteen.menuItems) {
      const qty = cart[item.id] ?? 0;
      if (qty > 0) {
        list.push({ name: item.name, price: item.price, qty });
      }
    }
    return list;
  }, [canteen, cart]);

  const totalAmount = useMemo(
    () =>
      selectedBookingItems.reduce((sum, item) => sum + item.price * item.qty, 0),
    [selectedBookingItems]
  );

  const myBookings = useMemo(() => {
    if (myBookingIds.length === 0) return bookings.slice(0, 3);
    const mine = bookings.filter((b) => myBookingIds.includes(b.id));
    return mine.length > 0 ? mine : bookings.slice(0, 3);
  }, [bookings, myBookingIds]);

  function updateItemQty(itemId: string, delta: number) {
    setCart((prev) => {
      const current = prev[itemId] ?? 0;
      const next = Math.max(0, Math.min(10, current + delta));
      if (next === 0) {
        const copy = { ...prev };
        delete copy[itemId];
        return copy;
      }
      return { ...prev, [itemId]: next };
    });
  }

  function handleAddRecommendedItems(items: MenuItem[]) {
    setCart((prev) => {
      const next = { ...prev };
      for (const item of items) {
        next[item.id] = (next[item.id] ?? 0) + 1;
      }
      return next;
    });
    requestAnimationFrame(() => {
      document
        .getElementById('student-booking-panel')
        ?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
  }

  async function handleConfirmBooking(e: FormEvent) {
    e.preventDefault();
    if (!canteen) return;
    if (canteen.status === MessStatus.CLOSED) {
      setBookingError('NMIET Canteen is currently Closed.');
      return;
    }
    if (!studentName.trim()) {
      setBookingError('Enter your full name to generate your booking token.');
      return;
    }
    if (seatsBooked > canteen.availableSeats && canteen.availableSeats > 0) {
      setBookingError(
        `Only ${canteen.availableSeats} seats are free right now. Reduce seats or book takeaway.`
      );
      return;
    }

    setSubmittingBooking(true);
    setBookingError(null);

    try {
      const created = await createStudentBooking({
        studentName: studentName.trim(),
        studentRollNo: studentRollNo.trim() || 'NMIET Student',
        mealSlot,
        seatsBooked,
        items: selectedBookingItems,
        totalAmount,
      });

      saveStoredBookingId(created.id);
      setMyBookingIds(getStoredBookingIds());
      setLatestToken(created);
      setCart({});
    } catch (err) {
      setBookingError(
        err instanceof Error ? err.message : 'Could not complete booking.'
      );
    } finally {
      setSubmittingBooking(false);
    }
  }

  async function handleCancelBooking(booking: BookingRecord) {
    try {
      await updateBookingStatus(booking, 'Cancelled');
    } catch (err) {
      setBookingError(
        err instanceof Error ? err.message : 'Failed to cancel booking.'
      );
    }
  }

  if (loading || !canteen) {
    return (
      <div className="space-y-5">
        <div className="bg-white border border-slate-200 rounded-2xl p-6 h-56 animate-pulse" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-6 h-96 animate-pulse" />
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-6 h-96 animate-pulse" />
        </div>
      </div>
    );
  }

  const occupied = Math.max(0, canteen.totalSeats - canteen.availableSeats);
  const occupancyPct =
    canteen.totalSeats > 0
      ? Math.min(100, Math.round((occupied / canteen.totalSeats) * 100))
      : 0;

  return (
    <div className="space-y-6">
      {firestoreError && (
        <div
          role="alert"
          className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <p className="text-sm text-amber-900">{firestoreError}</p>
          <button
            type="button"
            onClick={onRetryConnection}
            className="min-h-[40px] px-4 py-2 bg-amber-900 text-white text-xs font-semibold rounded-lg hover:bg-amber-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Retry Sync
          </button>
        </div>
      )}

      {/* NMIET Canteen Hero Status & Crowd Scene */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 sm:p-7 flex flex-col justify-between">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs font-medium text-orange-600">
                {canteen.location}
              </p>
              <span className="text-xs text-slate-500 tabular-nums">
                {formatUpdatedTime(canteen.updatedAt)}
              </span>
            </div>

            <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight mt-1 text-balance">
              {canteen.name}
            </h1>
            <p className="mt-1.5 text-sm text-slate-600">
              {canteen.timings} · Book your seat &amp; meal directly from campus
            </p>

            <div className="mt-5 pt-5 border-t border-slate-100 grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div>
                <div className="text-xs text-slate-500">Status</div>
                <div className="mt-1">
                  <StatusIndicator status={canteen.status} />
                </div>
              </div>

              <div>
                <div className="text-xs text-slate-500">Crowd Scene</div>
                <div
                  className={`mt-1 text-sm font-bold ${
                    canteen.crowdLevel === CrowdLevel.FULL
                      ? 'text-amber-700'
                      : canteen.crowdLevel === CrowdLevel.MEDIUM
                        ? 'text-orange-700'
                        : 'text-emerald-700'
                  }`}
                >
                  {canteen.crowdLevel} Crowd
                </div>
              </div>

              <div>
                <div className="text-xs text-slate-500">Seats Free</div>
                <div className="mt-1 font-mono tabular-nums text-sm font-bold text-slate-900">
                  {canteen.availableSeats} / {canteen.totalSeats}
                </div>
              </div>

              <div>
                <div className="text-xs text-slate-500">Standard Thali</div>
                <div className="mt-1 font-mono tabular-nums text-sm font-bold text-slate-900">
                  ₹{canteen.thaliPrice}
                </div>
              </div>
            </div>
          </div>

          <div className="mt-5 pt-4 border-t border-slate-100">
            <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
              <span>Live dining hall occupancy</span>
              <span className="font-mono tabular-nums font-medium text-slate-800">
                {occupancyPct}% occupied
              </span>
            </div>
            <div
              className="h-2 w-full bg-slate-100 rounded-full overflow-hidden"
              role="progressbar"
              aria-valuenow={occupancyPct}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={`NMIET Canteen occupancy ${occupancyPct}%`}
            >
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  canteen.crowdLevel === CrowdLevel.FULL
                    ? 'bg-amber-600'
                    : canteen.crowdLevel === CrowdLevel.MEDIUM
                      ? 'bg-orange-500'
                      : 'bg-emerald-600'
                }`}
                style={{ width: `${occupancyPct}%` }}
              />
            </div>
          </div>
        </section>

        <div className="lg:col-span-5 flex">
          <div className="relative w-full min-h-[220px] lg:min-h-full rounded-2xl overflow-hidden border border-slate-200 bg-slate-900">
            {!bannerImgFailed ? (
              <img
                src="/src/assets/images/pune_thali_banner_1796305169369.jpg"
                alt="Fresh student thali served at NMIET Campus Canteen"
                referrerPolicy="no-referrer"
                onError={() => setBannerImgFailed(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full bg-gradient-to-br from-slate-800 via-slate-900 to-orange-950" />
            )}

            <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/35 to-transparent" />
            <div className="absolute inset-x-0 bottom-0 p-5 sm:p-6 text-white">
              <p className="text-xs font-medium text-orange-300">
                Today&apos;s Live Menu · {canteen.menuItems.filter((m) => m.available).length} items serving
              </p>
              <p className="font-display text-lg font-bold mt-1">
                Skip the break-time queue at NMIET
              </p>
              <p className="text-xs text-slate-300 mt-0.5">
                Pick items below, reserve your seat, and show your token at the counter.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Main 2-Column Workspace: Menu & AI Finder + Booking Drawer */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 space-y-6">
          <SmartMealFinder
            canteen={canteen}
            onAddItemsToBooking={handleAddRecommendedItems}
          />

          <section
            aria-label="NMIET Canteen Menu & Prices"
            className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-lg sm:text-xl font-bold text-slate-900">
                  Today&apos;s Menu &amp; Prices
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Tap + to add dishes to your booking
                </p>
              </div>

              <div className="relative w-full sm:w-60">
                <Search
                  className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                  placeholder="Search pohe, thali, chai..."
                  aria-label="Search NMIET menu items"
                  className="w-full min-h-[42px] pl-9 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-orange-500"
                />
              </div>
            </div>

            <div
              className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-100 rounded-xl w-fit"
              role="group"
              aria-label="Filter menu by category"
            >
              {(
                ['All', 'Breakfast & Snacks', 'Lunch', 'Dinner'] as const
              ).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`min-h-[38px] px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    categoryFilter === cat
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="divide-y divide-slate-100">
              {filteredItems.length === 0 ? (
                <p className="py-8 text-center text-sm text-slate-500">
                  No menu items match your search.
                </p>
              ) : (
                filteredItems.map((item) => {
                  const qty = cart[item.id] ?? 0;
                  return (
                    <div
                      key={item.id}
                      className="py-3.5 flex items-center justify-between gap-4"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span
                            className={`text-sm sm:text-base font-semibold ${
                              item.available
                                ? 'text-slate-900'
                                : 'text-slate-400 line-through'
                            }`}
                          >
                            {item.name}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {item.category}
                          {!item.available && ' · Sold out'}
                        </p>
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        <span className="font-mono tabular-nums text-sm sm:text-base font-bold text-slate-900">
                          ₹{item.price}
                        </span>

                        {item.available ? (
                          qty > 0 ? (
                            <div className="inline-flex items-center gap-1 bg-slate-100 rounded-xl p-1">
                              <button
                                type="button"
                                onClick={() => updateItemQty(item.id, -1)}
                                aria-label={`Remove one ${item.name}`}
                                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg bg-white text-slate-800 hover:bg-slate-200 transition-colors cursor-pointer"
                              >
                                <Minus className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                              <span className="font-mono tabular-nums text-xs font-bold text-slate-900 w-6 text-center">
                                {qty}
                              </span>
                              <button
                                type="button"
                                onClick={() => updateItemQty(item.id, 1)}
                                aria-label={`Add one more ${item.name}`}
                                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg bg-orange-600 text-white hover:bg-orange-700 transition-colors cursor-pointer"
                              >
                                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => updateItemQty(item.id, 1)}
                              className="min-h-[40px] px-3.5 py-2 bg-slate-100 hover:bg-orange-600 hover:text-white text-slate-900 text-xs font-semibold rounded-xl transition-colors inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                            >
                              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Add</span>
                            </button>
                          )
                        ) : (
                          <span className="text-xs font-medium text-slate-400 px-2">
                            Unavailable
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </section>
        </div>

        {/* Right Column: Book Seat & Meal + Live Token Tracker */}
        <div className="lg:col-span-5 space-y-6">
          <form
            id="student-booking-panel"
            onSubmit={handleConfirmBooking}
            className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5"
          >
            <div>
              <p className="text-xs font-medium text-orange-600">
                Instant Seat &amp; Meal Booking
              </p>
              <h2 className="font-display text-lg sm:text-xl font-bold text-slate-900 mt-0.5">
                Reserve at NMIET Canteen
              </h2>
            </div>

            {latestToken && (
              <div
                role="status"
                className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-sm font-bold text-emerald-900">
                    <CheckCircle2 className="w-4 h-4 text-emerald-700" aria-hidden="true" />
                    <span>Booking Confirmed</span>
                  </span>
                  <span className="font-mono tabular-nums text-base font-bold text-emerald-900">
                    {latestToken.tokenCode}
                  </span>
                </div>
                <p className="text-xs text-emerald-800">
                  {latestToken.seatsBooked} seat(s) · {latestToken.mealSlot} · Total{' '}
                  <strong className="font-mono tabular-nums">
                    ₹{latestToken.totalAmount}
                  </strong>
                </p>
              </div>
            )}

            <div className="pt-3 border-t border-slate-100 space-y-3">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
                <span>Selected Meal Items</span>
                {selectedBookingItems.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setCart({})}
                    className="text-slate-500 hover:text-slate-900 cursor-pointer"
                  >
                    Clear items
                  </button>
                )}
              </div>

              {selectedBookingItems.length === 0 ? (
                <p className="text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-3">
                  No dishes added yet — add items from the menu on the left, or book seat-only reservation below.
                </p>
              ) : (
                <div className="space-y-1.5 bg-slate-50 border border-slate-200 rounded-xl p-3.5">
                  {selectedBookingItems.map((item) => (
                    <div
                      key={item.name}
                      className="flex items-center justify-between text-xs sm:text-sm text-slate-700"
                    >
                      <span>
                        {item.qty}× {item.name}
                      </span>
                      <span className="font-mono tabular-nums font-semibold text-slate-900">
                        ₹{item.price * item.qty}
                      </span>
                    </div>
                  ))}
                  <div className="pt-2 mt-2 border-t border-slate-200 flex items-center justify-between text-sm font-bold text-slate-900">
                    <span>Total Payable at Counter</span>
                    <span className="font-mono tabular-nums">₹{totalAmount}</span>
                  </div>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="student-name-input"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Student Name
                </label>
                <input
                  id="student-name-input"
                  type="text"
                  required
                  value={studentName}
                  onChange={(e) => setStudentName(e.target.value)}
                  placeholder="e.g. Rohan Patil"
                  className="w-full min-h-[44px] px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-900 focus:outline-none focus:bg-white focus:border-orange-500"
                />
              </div>
              <div>
                <label
                  htmlFor="student-roll-input"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Class / Roll No.
                </label>
                <input
                  id="student-roll-input"
                  type="text"
                  value={studentRollNo}
                  onChange={(e) => setStudentRollNo(e.target.value)}
                  placeholder="e.g. TE-COMP-24"
                  className="w-full min-h-[44px] px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-900 focus:outline-none focus:bg-white focus:border-orange-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <span className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Meal Slot
                </span>
                <div className="grid grid-cols-2 gap-1.5">
                  {(['Breakfast', 'Lunch', 'Snacks', 'Dinner'] as const).map(
                    (slot) => (
                      <button
                        key={slot}
                        type="button"
                        onClick={() => setMealSlot(slot)}
                        className={`min-h-[40px] px-2.5 py-1.5 text-xs font-semibold rounded-xl border transition-colors cursor-pointer ${
                          mealSlot === slot
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {slot}
                      </button>
                    )
                  )}
                </div>
              </div>

              <div>
                <span className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Seats to Reserve
                </span>
                <div className="grid grid-cols-4 gap-1.5">
                  {[1, 2, 3, 4].map((count) => (
                    <button
                      key={count}
                      type="button"
                      onClick={() => setSeatsBooked(count)}
                      className={`min-h-[40px] font-mono tabular-nums text-sm font-bold rounded-xl border transition-colors cursor-pointer ${
                        seatsBooked === count
                          ? 'bg-orange-600 text-white border-orange-600'
                          : 'bg-slate-50 text-slate-800 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {count}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {bookingError && (
              <p role="alert" className="text-xs font-medium text-red-700">
                {bookingError}
              </p>
            )}

            <button
              type="submit"
              disabled={submittingBooking || canteen.status === MessStatus.CLOSED}
              className="w-full min-h-[48px] px-5 py-3 bg-orange-600 hover:bg-orange-700 disabled:bg-slate-300 text-white text-sm font-semibold rounded-xl transition-colors inline-flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed"
            >
              {submittingBooking ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  <span>Reserving...</span>
                </>
              ) : canteen.status === MessStatus.CLOSED ? (
                <span>Canteen Currently Closed</span>
              ) : (
                <span>
                  Book Now {totalAmount > 0 ? `(₹${totalAmount})` : '(Seat Reservation)'}
                </span>
              )}
            </button>
          </form>

          {/* My Live Booking Tokens */}
          <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Ticket className="w-4 h-4 text-orange-600" aria-hidden="true" />
                <h2 className="font-display text-base sm:text-lg font-bold text-slate-900">
                  Live Booking Tokens
                </h2>
              </div>
              <span className="text-xs text-slate-500">Real-time counter status</span>
            </div>

            {myBookings.length === 0 ? (
              <p className="text-xs sm:text-sm text-slate-500 py-3">
                No active bookings yet. Reserve a seat or meal above to get your counter token.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {myBookings.map((b) => (
                  <div key={b.id} className="py-3.5 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-mono tabular-nums text-sm font-bold text-slate-900">
                          {b.tokenCode}
                        </span>
                        <span className="text-xs text-slate-500 truncate">
                          · {b.studentName} ({b.mealSlot})
                        </span>
                      </div>
                      <span
                        className={`text-xs font-bold whitespace-nowrap ${
                          b.status === 'Ready'
                            ? 'text-emerald-700'
                            : b.status === 'Confirmed'
                              ? 'text-orange-600'
                              : b.status === 'Served'
                                ? 'text-slate-600'
                                : 'text-red-600'
                        }`}
                      >
                        {b.status}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-xs text-slate-600">
                      <span className="truncate">
                        {b.items.length > 0
                          ? b.items.map((i) => `${i.qty}× ${i.name}`).join(', ')
                          : 'Seat-only reservation'}{' '}
                        · {b.seatsBooked} seat(s)
                      </span>
                      <span className="font-mono tabular-nums font-semibold text-slate-900 shrink-0">
                        ₹{b.totalAmount}
                      </span>
                    </div>

                    {b.status === 'Confirmed' && (
                      <div className="pt-1">
                        <button
                          type="button"
                          onClick={() => handleCancelBooking(b)}
                          className="text-xs font-medium text-red-600 hover:text-red-800 inline-flex items-center gap-1 cursor-pointer min-h-[32px]"
                        >
                          <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Cancel Booking</span>
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
