import { useCallback, useEffect, useState } from 'react';
import { Store, UtensilsCrossed } from 'lucide-react';
import { testFirestoreConnection } from './lib/firebase';
import {
  subscribeToBookings,
  subscribeToNmietCanteen,
} from './lib/messService';
import { BookingRecord, CanteenState } from './types/mess';
import { StudentView } from './components/StudentView';
import { MessOwnerView } from './components/MessOwnerView';

type ActiveTab = 'student' | 'owner';

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('student');
  const [canteen, setCanteen] = useState<CanteenState | null>(null);
  const [bookings, setBookings] = useState<BookingRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [firestoreError, setFirestoreError] = useState<string | null>(null);
  const [retryTick, setRetryTick] = useState(0);

  useEffect(() => {
    setLoading(true);
    setFirestoreError(null);

    testFirestoreConnection();

    const unsubCanteen = subscribeToNmietCanteen(
      (data) => {
        setCanteen(data);
        setLoading(false);
        setFirestoreError(null);
      },
      (errMessage) => {
        setFirestoreError(errMessage);
        setLoading(false);
      }
    );

    const unsubBookings = subscribeToBookings(
      (records) => {
        setBookings(records);
      },
      (errMessage) => {
        setFirestoreError((prev) => prev ?? errMessage);
      }
    );

    return () => {
      unsubCanteen();
      unsubBookings();
    };
  }, [retryTick]);

  const handleRetry = useCallback(() => {
    setRetryTick((t) => t + 1);
  }, []);

  function navigateToSection(elementId: string) {
    setActiveTab('student');
    requestAnimationFrame(() => {
      document
        .getElementById(elementId)
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#F8F9FA] text-slate-900 pb-20 md:pb-8">
      {/* Top Bar: strict 3-zone contract, zero URL mutation */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-12 sm:h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => {
              setActiveTab('student');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="font-display text-xl font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
          >
            NMIET Canteen
          </button>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <button
              type="button"
              onClick={() => setActiveTab('student')}
              className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer py-1 ${
                activeTab === 'student'
                  ? 'text-slate-900 underline underline-offset-8 decoration-2 decoration-orange-600'
                  : ''
              }`}
            >
              Student View
            </button>
            <button
              type="button"
              onClick={() => navigateToSection('smart-meal-finder')}
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer py-1"
            >
              AI Meal Finder
            </button>
            <button
              type="button"
              onClick={() => navigateToSection('student-booking-panel')}
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer py-1"
            >
              Book Seat
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('owner')}
              className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer py-1 ${
                activeTab === 'owner'
                  ? 'text-slate-900 underline underline-offset-8 decoration-2 decoration-orange-600'
                  : ''
              }`}
            >
              Owner Portal
            </button>
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() =>
                setActiveTab((prev) => (prev === 'student' ? 'owner' : 'student'))
              }
              className="min-h-[38px] sm:min-h-[42px] px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {activeTab === 'student' ? 'Owner Portal' : 'Student View'}
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 pt-5 sm:pt-7">
        <div className="hidden md:flex items-center justify-between gap-4 mb-6">
          <div
            className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl"
            role="tablist"
            aria-label="NMIET Canteen View Switcher"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'student'}
              onClick={() => setActiveTab('student')}
              className={`min-h-[42px] px-4 py-2 text-sm font-semibold rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'student'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <UtensilsCrossed className="w-4 h-4" aria-hidden="true" />
              <span>Student View &amp; Booking</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'owner'}
              onClick={() => setActiveTab('owner')}
              className={`min-h-[42px] px-4 py-2 text-sm font-semibold rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'owner'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Store className="w-4 h-4" aria-hidden="true" />
              <span>Canteen Owner Portal</span>
            </button>
          </div>

          <p className="text-xs text-slate-500">
            NMIET Campus, Talegaon Dabhade, Pune
          </p>
        </div>

        {activeTab === 'student' ? (
          <StudentView
            canteen={canteen}
            bookings={bookings}
            loading={loading}
            firestoreError={firestoreError}
            onRetryConnection={handleRetry}
          />
        ) : (
          <MessOwnerView
            canteen={canteen}
            bookings={bookings}
            loading={loading}
            firestoreError={firestoreError}
          />
        )}
      </main>

      {/* Mobile bottom thumb-zone tab bar */}
      <nav
        aria-label="Mobile view switcher"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-14 bg-white/95 backdrop-blur-md border-t border-slate-200 grid grid-cols-2"
      >
        <button
          type="button"
          onClick={() => setActiveTab('student')}
          className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition-colors cursor-pointer ${
            activeTab === 'student' ? 'text-orange-600' : 'text-slate-500'
          }`}
        >
          <UtensilsCrossed className="w-5 h-5" aria-hidden="true" />
          <span>Student &amp; Book</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('owner')}
          className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition-colors cursor-pointer ${
            activeTab === 'owner' ? 'text-orange-600' : 'text-slate-500'
          }`}
        >
          <Store className="w-5 h-5" aria-hidden="true" />
          <span>Canteen Owner</span>
        </button>
      </nav>
    </div>
  );
}
