import { ChangeEvent, FormEvent, useEffect, useState } from 'react';
import {
  Camera,
  Check,
  FileText,
  Loader2,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  BookingRecord,
  BookingStatus,
  CanteenState,
  CrowdLevel,
  MenuCategory,
  MenuItem,
  MessStatus,
  ScannedMenuResult,
} from '../types/mess';
import {
  updateBookingStatus,
  updateNmietCanteen,
} from '../lib/messService';
import { StatusIndicator } from './StatusIndicator';

interface MessOwnerViewProps {
  canteen: CanteenState | null;
  bookings: BookingRecord[];
  loading: boolean;
  firestoreError: string | null;
}

const SAMPLE_BOARD_URL =
  '/src/assets/images/sample_handwritten_menu_1796305170294.jpg';

export function MessOwnerView({
  canteen,
  bookings,
  loading,
  firestoreError,
}: MessOwnerViewProps) {
  const [thaliPrice, setThaliPrice] = useState<number>(70);
  const [availableSeats, setAvailableSeats] = useState<number>(38);
  const [totalSeats, setTotalSeats] = useState<number>(60);
  const [timings, setTimings] = useState<string>('');
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);

  // New dish inputs
  const [newDishName, setNewDishName] = useState('');
  const [newDishPrice, setNewDishPrice] = useState<string>('50');
  const [newDishCategory, setNewDishCategory] =
    useState<MenuCategory>('Lunch');

  // Bulk price text / CSV importer
  const [showBulkUpload, setShowBulkUpload] = useState(false);
  const [bulkPriceText, setBulkPriceText] = useState(
    'Kanda Pohe, 25, Breakfast & Snacks\nMisal Pav, 50, Breakfast & Snacks\nRegular Veg Thali, 70, Lunch\nSpecial Paneer Thali, 90, Lunch\nMatki Usal & Bhakri, 60, Dinner'
  );

  // Gemini Vision scanning
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [scanResult, setScanResult] = useState<ScannedMenuResult | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);

  const [saving, setSaving] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    if (!canteen) return;
    setThaliPrice(canteen.thaliPrice);
    setAvailableSeats(canteen.availableSeats);
    setTotalSeats(canteen.totalSeats);
    setTimings(canteen.timings);
    setMenuItems(canteen.menuItems.map((i) => ({ ...i })));
  }, [
    canteen?.thaliPrice,
    canteen?.availableSeats,
    canteen?.totalSeats,
    canteen?.timings,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    JSON.stringify(canteen?.menuItems),
  ]);

  function flashNotice(message: string) {
    setSyncNotice(message);
    window.setTimeout(() => {
      setSyncNotice((prev) => (prev === message ? null : prev));
    }, 3000);
  }

  async function handleCrowdChange(level: CrowdLevel) {
    if (!canteen) return;
    setSaveError(null);

    let nextStatus = canteen.status;
    let nextSeats = availableSeats;

    if (level === CrowdLevel.FULL) {
      if (canteen.status === MessStatus.OPEN) {
        nextStatus = MessStatus.CROWDED;
      }
      nextSeats = Math.min(availableSeats, Math.max(2, Math.round(totalSeats * 0.1)));
    } else if (level === CrowdLevel.MEDIUM) {
      if (canteen.status === MessStatus.CROWDED) {
        nextStatus = MessStatus.OPEN;
      }
      nextSeats = Math.round(totalSeats * 0.45);
    } else if (level === CrowdLevel.LOW) {
      if (canteen.status === MessStatus.CROWDED) {
        nextStatus = MessStatus.OPEN;
      }
      nextSeats = Math.max(availableSeats, Math.round(totalSeats * 0.7));
    }

    setAvailableSeats(nextSeats);
    try {
      await updateNmietCanteen({
        crowdLevel: level,
        status: nextStatus,
        availableSeats: nextSeats,
      });
      flashNotice(`Crowd scene changed to ${level}`);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Failed to update crowd.');
    }
  }

  async function handleStatusChange(status: MessStatus) {
    if (!canteen) return;
    setSaveError(null);
    const nextSeats = status === MessStatus.CLOSED ? 0 : availableSeats;
    if (status === MessStatus.CLOSED) {
      setAvailableSeats(0);
    }
    try {
      await updateNmietCanteen({ status, availableSeats: nextSeats });
      flashNotice(`NMIET Canteen status set to ${status}`);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Failed to update status.');
    }
  }

  async function adjustSeats(delta: number) {
    if (!canteen) return;
    const clamped = Math.max(0, Math.min(totalSeats, availableSeats + delta));
    setAvailableSeats(clamped);
    try {
      await updateNmietCanteen({ availableSeats: clamped });
      flashNotice(`Seats updated: ${clamped} free`);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Failed to update seats.');
    }
  }

  async function analyzeMenuImage(dataUrl: string, mimeType: string) {
    setPreviewUrl(dataUrl);
    setScanning(true);
    setScanError(null);
    setScanResult(null);

    try {
      const response = await fetch('/api/gemini/scan-menu', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageBase64: dataUrl, mimeType }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Could not read menu board image.');
      }

      const result = data as ScannedMenuResult;
      setScanResult(result);

      if (Array.isArray(result.items) && result.items.length > 0) {
        const scannedItems: MenuItem[] = result.items.map((item, idx) => ({
          id: `scan-${Date.now()}-${idx}`,
          name: item.name,
          price: Math.max(5, Number(item.price) || thaliPrice),
          category: item.category,
          available: true,
        }));
        setMenuItems(scannedItems);
      }

      if (
        typeof result.detectedThaliPrice === 'number' &&
        result.detectedThaliPrice > 0
      ) {
        setThaliPrice(result.detectedThaliPrice);
      }

      flashNotice('Prices & items extracted from photo — review and publish');
    } catch (err) {
      setScanError(
        err instanceof Error ? err.message : 'Failed to scan menu board.'
      );
    } finally {
      setScanning(false);
    }
  }

  function handlePhotoUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        analyzeMenuImage(reader.result, file.type || 'image/jpeg');
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  }

  async function handleTestSampleBoard() {
    setScanning(true);
    setScanError(null);
    try {
      const res = await fetch(SAMPLE_BOARD_URL);
      if (!res.ok) throw new Error('Could not load sample menu board.');
      const blob = await res.blob();
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          analyzeMenuImage(reader.result, blob.type || 'image/jpeg');
        }
      };
      reader.readAsDataURL(blob);
    } catch (err) {
      setScanning(false);
      setScanError(err instanceof Error ? err.message : 'Failed to load sample.');
    }
  }

  function parseBulkPriceLines(rawText: string) {
    const lines = rawText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    const parsed: MenuItem[] = [];
    lines.forEach((line, idx) => {
      const parts = line.split(/[,|\t-]+/).map((p) => p.trim());
      const name = parts[0];
      if (!name) return;
      const priceVal = Number(String(parts[1] ?? '').replace(/[^\d.]/g, ''));
      const rawCat = (parts[2] ?? '').toLowerCase();
      let category: MenuCategory = 'Lunch';
      if (rawCat.includes('breakfast') || rawCat.includes('snack')) {
        category = 'Breakfast & Snacks';
      } else if (rawCat.includes('dinner')) {
        category = 'Dinner';
      }

      parsed.push({
        id: `bulk-${Date.now()}-${idx}`,
        name,
        price: priceVal > 0 ? Math.round(priceVal) : thaliPrice,
        category,
        available: true,
      });
    });

    if (parsed.length > 0) {
      setMenuItems(parsed);
      setShowBulkUpload(false);
      flashNotice(`Loaded ${parsed.length} priced items — click Publish Live`);
    }
  }

  function handleCsvFileUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setBulkPriceText(reader.result);
        parseBulkPriceLines(reader.result);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  }

  function handleAddDish() {
    const name = newDishName.trim();
    if (!name) return;
    const price = Math.max(5, Math.round(Number(newDishPrice) || 50));
    setMenuItems((prev) => [
      ...prev,
      {
        id: `item-${Date.now()}`,
        name,
        price,
        category: newDishCategory,
        available: true,
      },
    ]);
    setNewDishName('');
  }

  async function handlePublishMenu(e: FormEvent) {
    e.preventDefault();
    if (!canteen) return;
    setSaving(true);
    setSaveError(null);

    const cleaned = menuItems
      .map((item) => ({
        ...item,
        name: item.name.trim(),
        price: Math.max(1, Math.round(Number(item.price) || 0)),
      }))
      .filter((item) => item.name.length > 0);

    try {
      await updateNmietCanteen({
        thaliPrice: Math.max(10, Number(thaliPrice) || 70),
        totalSeats: Math.max(5, Number(totalSeats) || 60),
        availableSeats: Math.max(0, Math.min(totalSeats, Number(availableSeats) || 0)),
        timings: timings.trim(),
        menuItems: cleaned,
      });
      flashNotice('NMIET Canteen prices & menu published live');
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Failed to publish menu.');
    } finally {
      setSaving(false);
    }
  }

  async function handleBookingAction(booking: BookingRecord, status: BookingStatus) {
    setSaveError(null);
    try {
      await updateBookingStatus(booking, status);
      flashNotice(`Token ${booking.tokenCode} marked ${status}`);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Failed to update booking.');
    }
  }

  if (loading || !canteen) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center">
        <Loader2 className="w-6 h-6 animate-spin text-orange-600 mx-auto" />
        <p className="mt-2 text-sm text-slate-600">Loading NMIET Canteen desk...</p>
      </div>
    );
  }

  const activeBookingsCount = bookings.filter(
    (b) => b.status === 'Confirmed' || b.status === 'Ready'
  ).length;

  return (
    <div className="space-y-5">
      {firestoreError && (
        <div
          role="alert"
          className="bg-amber-50 border border-amber-200 rounded-2xl p-4 text-sm text-amber-900"
        >
          {firestoreError}
        </div>
      )}

      {/* Owner Header Strip */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-orange-600">
            NMIET Campus Canteen · Owner Portal
          </p>
          <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900 mt-0.5">
            Upload prices, change crowd scenes &amp; manage bookings
          </h1>
        </div>

        <div className="flex items-center gap-5 text-sm shrink-0">
          <div>
            <div className="text-xs text-slate-500">Active Tokens</div>
            <div className="font-mono tabular-nums font-bold text-slate-900">
              {activeBookingsCount}
            </div>
          </div>
          <div className="pl-5 border-l border-slate-200">
            <div className="text-xs text-slate-500">Seats Free</div>
            <div className="font-mono tabular-nums font-bold text-slate-900">
              {availableSeats} / {totalSeats}
            </div>
          </div>
          <div className="pl-5 border-l border-slate-200">
            <StatusIndicator status={canteen.status} />
          </div>
        </div>
      </div>

      {syncNotice && (
        <div
          role="status"
          className="bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-xl px-4 py-3 text-sm font-medium flex items-center gap-2"
        >
          <Check className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
          <span>{syncNotice}</span>
        </div>
      )}

      {saveError && (
        <div
          role="alert"
          className="bg-red-50 border border-red-200 text-red-900 rounded-xl px-4 py-3 text-sm font-medium"
        >
          {saveError}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Crowd Scene Controls + Photo/CSV Price Upload */}
        <div className="lg:col-span-5 space-y-5">
          <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900">
                Change Crowd Scene &amp; Status
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Updates student screens at NMIET in real time
              </p>
            </div>

            <div>
              <span className="block text-xs font-semibold text-slate-700 mb-2">
                Crowd Scene
              </span>
              <div className="grid grid-cols-3 gap-2">
                {([CrowdLevel.LOW, CrowdLevel.MEDIUM, CrowdLevel.FULL] as const).map(
                  (level) => {
                    const active = canteen.crowdLevel === level;
                    return (
                      <button
                        key={level}
                        type="button"
                        onClick={() => handleCrowdChange(level)}
                        className={`min-h-[48px] px-3 py-2 rounded-xl text-sm font-semibold border transition-colors cursor-pointer ${
                          active
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-slate-50 text-slate-800 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {level}
                      </button>
                    );
                  }
                )}
              </div>
            </div>

            <div className="pt-4 border-t border-slate-100">
              <span className="block text-xs font-semibold text-slate-700 mb-2">
                Canteen Status
              </span>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    MessStatus.OPEN,
                    MessStatus.CROWDED,
                    MessStatus.FINISHING_SOON,
                    MessStatus.CLOSED,
                  ] as const
                ).map((statusOption) => {
                  const active = canteen.status === statusOption;
                  return (
                    <button
                      key={statusOption}
                      type="button"
                      onClick={() => handleStatusChange(statusOption)}
                      className={`min-h-[44px] px-3 py-2 rounded-xl text-xs sm:text-sm font-semibold border transition-colors text-left cursor-pointer ${
                        active
                          ? 'bg-orange-600 text-white border-orange-600'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {statusOption}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="pt-4 border-t border-slate-100">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold text-slate-700">
                  Quick Seat Adjustment
                </span>
                <span className="font-mono tabular-nums text-sm font-bold text-slate-900">
                  {availableSeats} / {totalSeats} free
                </span>
              </div>
              <div className="grid grid-cols-4 gap-2">
                {[-5, -1, 1, 5].map((delta) => (
                  <button
                    key={delta}
                    type="button"
                    onClick={() => adjustSeats(delta)}
                    className="min-h-[44px] bg-slate-100 hover:bg-slate-200 text-slate-900 font-mono tabular-nums text-sm font-semibold rounded-xl transition-colors cursor-pointer"
                  >
                    {delta > 0 ? `+${delta}` : delta}
                  </button>
                ))}
              </div>
            </div>
          </section>

          {/* Upload Menu & Prices (Photo Vision OR CSV/Text) */}
          <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
            <div>
              <p className="text-xs font-medium text-orange-600">
                Upload Prices &amp; Menu Board
              </p>
              <h2 className="font-display text-lg font-bold text-slate-900 mt-0.5">
                Scan board photo or upload price list
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 mt-1">
                Upload a photo of NMIET&apos;s rate board (Gemini Vision reads dishes and ₹ prices) or import a text/CSV list.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <label className="flex-1 min-h-[46px] px-4 py-2 bg-orange-600 hover:bg-orange-700 text-white text-xs sm:text-sm font-semibold rounded-xl transition-colors inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap">
                <Camera className="w-4 h-4" aria-hidden="true" />
                <span>Scan Rate Board Photo</span>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handlePhotoUpload}
                  disabled={scanning}
                  className="sr-only"
                />
              </label>

              <button
                type="button"
                onClick={handleTestSampleBoard}
                disabled={scanning}
                className="min-h-[46px] px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold rounded-xl transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Upload className="w-4 h-4" aria-hidden="true" />
                <span>Sample Board</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
              <label className="min-h-[40px] px-3.5 py-2 bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs font-semibold rounded-xl transition-colors inline-flex items-center gap-1.5 cursor-pointer">
                <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Upload .CSV / .TXT Prices</span>
                <input
                  type="file"
                  accept=".csv,.txt,text/csv,text/plain"
                  onChange={handleCsvFileUpload}
                  className="sr-only"
                />
              </label>

              <button
                type="button"
                onClick={() => setShowBulkUpload((prev) => !prev)}
                className="min-h-[40px] px-3.5 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                {showBulkUpload ? 'Hide Paste Box' : 'Paste Price List'}
              </button>
            </div>

            {showBulkUpload && (
              <div className="space-y-2.5 pt-2">
                <textarea
                  rows={5}
                  value={bulkPriceText}
                  onChange={(e) => setBulkPriceText(e.target.value)}
                  placeholder="Item Name, Price, Category"
                  className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl font-mono text-xs text-slate-900 focus:outline-none focus:border-orange-500"
                />
                <button
                  type="button"
                  onClick={() => parseBulkPriceLines(bulkPriceText)}
                  className="min-h-[42px] px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-xl cursor-pointer"
                >
                  Load Items into Editor
                </button>
              </div>
            )}

            {scanning && (
              <div className="flex items-center gap-2 text-sm text-slate-700 pt-2">
                <Loader2 className="w-4 h-4 animate-spin text-orange-600 shrink-0" />
                <span>Reading menu items &amp; prices with Gemini Vision...</span>
              </div>
            )}

            {scanError && (
              <p role="alert" className="text-xs font-medium text-red-700">
                {scanError}
              </p>
            )}

            {previewUrl && (
              <div className="space-y-2 pt-2">
                <div className="rounded-xl overflow-hidden border border-slate-200 aspect-[4/3] bg-slate-100">
                  <img
                    src={previewUrl}
                    alt="Uploaded NMIET Canteen menu board"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
                {scanResult && (
                  <p className="text-xs text-slate-600">{scanResult.boardNotes}</p>
                )}
              </div>
            )}
          </section>
        </div>

        {/* Right Column: Live Student Bookings Queue + Priced Menu Editor */}
        <div className="lg:col-span-7 space-y-6">
          <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900">
                  Student Bookings Queue
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Real-time seat &amp; meal orders from NMIET students
                </p>
              </div>
              <span className="font-mono tabular-nums text-xs font-semibold text-slate-700">
                {bookings.length} recent
              </span>
            </div>

            {bookings.length === 0 ? (
              <p className="text-sm text-slate-500 py-4">
                No student bookings yet. Orders placed in Student View appear here immediately.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto pr-1">
                {bookings.map((b) => (
                  <div
                    key={b.id}
                    className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="font-mono tabular-nums text-sm font-bold text-slate-900">
                          {b.tokenCode}
                        </span>
                        <span className="text-sm font-semibold text-slate-800 truncate">
                          {b.studentName}
                        </span>
                        <span className="text-xs text-slate-500">
                          · {b.studentRollNo}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600">
                        {b.mealSlot} · {b.seatsBooked} seat(s) ·{' '}
                        {b.items.length > 0
                          ? b.items.map((i) => `${i.qty}× ${i.name}`).join(', ')
                          : 'Seat-only'}
                        {' · '}
                        <strong className="font-mono tabular-nums text-slate-900">
                          ₹{b.totalAmount}
                        </strong>
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {b.status === 'Confirmed' && (
                        <button
                          type="button"
                          onClick={() => handleBookingAction(b, 'Ready')}
                          className="min-h-[36px] px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer"
                        >
                          Mark Ready
                        </button>
                      )}
                      {(b.status === 'Confirmed' || b.status === 'Ready') && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleBookingAction(b, 'Served')}
                            className="min-h-[36px] px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer"
                          >
                            Served
                          </button>
                          <button
                            type="button"
                            onClick={() => handleBookingAction(b, 'Cancelled')}
                            className="min-h-[36px] px-2.5 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                          >
                            Cancel
                          </button>
                        </>
                      )}
                      {(b.status === 'Served' || b.status === 'Cancelled') && (
                        <span className="text-xs font-semibold text-slate-500 px-2">
                          {b.status}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <form
            onSubmit={handlePublishMenu}
            className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5"
          >
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-lg sm:text-xl font-bold text-slate-900">
                  Edit Menu Items &amp; Prices (₹)
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Adjust any dish price, toggle availability, and publish live
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3 border-t border-slate-100">
              <div>
                <label
                  htmlFor="owner-thali-price"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Standard Thali Price (₹)
                </label>
                <input
                  id="owner-thali-price"
                  type="number"
                  min={10}
                  max={500}
                  value={thaliPrice}
                  onChange={(e) => setThaliPrice(Number(e.target.value))}
                  className="w-full min-h-[44px] px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl font-mono tabular-nums text-sm text-slate-900 focus:outline-none focus:border-orange-500"
                />
              </div>

              <div>
                <label
                  htmlFor="owner-total-seats"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Total Dining Seats
                </label>
                <input
                  id="owner-total-seats"
                  type="number"
                  min={5}
                  max={400}
                  value={totalSeats}
                  onChange={(e) => setTotalSeats(Number(e.target.value))}
                  className="w-full min-h-[44px] px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl font-mono tabular-nums text-sm text-slate-900 focus:outline-none focus:border-orange-500"
                />
              </div>

              <div>
                <label
                  htmlFor="owner-timings"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Canteen Timings
                </label>
                <input
                  id="owner-timings"
                  type="text"
                  value={timings}
                  onChange={(e) => setTimings(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-900 focus:outline-none focus:border-orange-500"
                />
              </div>
            </div>

            <div className="space-y-2.5 pt-3 border-t border-slate-100">
              {menuItems.map((item, idx) => (
                <div
                  key={item.id}
                  className="grid grid-cols-12 gap-2 items-center"
                >
                  <input
                    type="text"
                    value={item.name}
                    onChange={(e) => {
                      const next = [...menuItems];
                      next[idx] = { ...item, name: e.target.value };
                      setMenuItems(next);
                    }}
                    aria-label={`Item ${idx + 1} name`}
                    className="col-span-12 sm:col-span-5 min-h-[42px] px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-900 focus:outline-none focus:bg-white focus:border-orange-500"
                  />

                  <div className="col-span-4 sm:col-span-2 relative">
                    <span className="text-xs text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2">
                      ₹
                    </span>
                    <input
                      type="number"
                      min={1}
                      max={999}
                      value={item.price}
                      onChange={(e) => {
                        const next = [...menuItems];
                        next[idx] = {
                          ...item,
                          price: Number(e.target.value),
                        };
                        setMenuItems(next);
                      }}
                      aria-label={`${item.name} price`}
                      className="w-full min-h-[42px] pl-6 pr-2 py-1.5 bg-slate-50 border border-slate-200 rounded-xl font-mono tabular-nums text-sm text-slate-900 focus:outline-none focus:bg-white focus:border-orange-500"
                    />
                  </div>

                  <select
                    value={item.category}
                    onChange={(e) => {
                      const next = [...menuItems];
                      next[idx] = {
                        ...item,
                        category: e.target.value as MenuCategory,
                      };
                      setMenuItems(next);
                    }}
                    aria-label={`${item.name} category`}
                    className="col-span-5 sm:col-span-3 min-h-[42px] px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:border-orange-500"
                  >
                    <option value="Breakfast & Snacks">Breakfast &amp; Snacks</option>
                    <option value="Lunch">Lunch</option>
                    <option value="Dinner">Dinner</option>
                  </select>

                  <div className="col-span-3 sm:col-span-2 flex items-center justify-end gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        const next = [...menuItems];
                        next[idx] = { ...item, available: !item.available };
                        setMenuItems(next);
                      }}
                      className={`min-h-[38px] px-2 py-1 text-[11px] font-semibold rounded-lg border cursor-pointer ${
                        item.available
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          : 'bg-slate-100 text-slate-500 border-slate-200'
                      }`}
                    >
                      {item.available ? 'On' : 'Off'}
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setMenuItems((prev) => prev.filter((_, i) => i !== idx))
                      }
                      aria-label={`Remove ${item.name}`}
                      className="min-h-[38px] min-w-[36px] flex items-center justify-center text-slate-400 hover:text-red-600 rounded-lg hover:bg-red-50 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Add New Dish & Price */}
            <div className="pt-3 border-t border-slate-100 grid grid-cols-12 gap-2 items-center">
              <input
                type="text"
                value={newDishName}
                onChange={(e) => setNewDishName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddDish();
                  }
                }}
                placeholder="New item (e.g. Sabudana Khichdi)"
                className="col-span-12 sm:col-span-5 min-h-[42px] px-3 py-1.5 bg-white border border-dashed border-slate-300 rounded-xl text-sm text-slate-900 focus:outline-none focus:border-orange-500"
              />
              <input
                type="number"
                min={5}
                value={newDishPrice}
                onChange={(e) => setNewDishPrice(e.target.value)}
                placeholder="₹ Price"
                className="col-span-4 sm:col-span-2 min-h-[42px] px-3 py-1.5 bg-white border border-dashed border-slate-300 rounded-xl font-mono tabular-nums text-sm text-slate-900 focus:outline-none focus:border-orange-500"
              />
              <select
                value={newDishCategory}
                onChange={(e) =>
                  setNewDishCategory(e.target.value as MenuCategory)
                }
                className="col-span-5 sm:col-span-3 min-h-[42px] px-2.5 py-1.5 bg-white border border-dashed border-slate-300 rounded-xl text-xs text-slate-800 focus:outline-none focus:border-orange-500"
              >
                <option value="Breakfast & Snacks">Breakfast &amp; Snacks</option>
                <option value="Lunch">Lunch</option>
                <option value="Dinner">Dinner</option>
              </select>
              <button
                type="button"
                onClick={handleAddDish}
                className="col-span-3 sm:col-span-2 min-h-[42px] px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-900 text-xs font-semibold rounded-xl inline-flex items-center justify-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Add</span>
              </button>
            </div>

            <div className="pt-4 border-t border-slate-100 flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="w-full sm:w-auto min-h-[48px] px-6 py-2.5 bg-orange-600 hover:bg-orange-700 disabled:bg-slate-300 text-white text-sm font-semibold rounded-xl transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                {saving ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    <span>Publishing...</span>
                  </>
                ) : (
                  <span>Publish Prices &amp; Menu Live</span>
                )}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
