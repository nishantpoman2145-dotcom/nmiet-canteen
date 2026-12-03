import { FormEvent, useState } from 'react';
import { ArrowRight, Loader2, Plus, Search, X } from 'lucide-react';
import {
  CanteenState,
  MealFinderRecommendation,
  MenuItem,
} from '../types/mess';

interface SmartMealFinderProps {
  canteen: CanteenState;
  onAddItemsToBooking: (items: MenuItem[]) => void;
}

const SAMPLE_PROMPTS = [
  'spicy meal under ₹95',
  'quick breakfast and chai under ₹45',
  'light dinner under ₹65',
];

export function SmartMealFinder({
  canteen,
  onAddItemsToBooking,
}: SmartMealFinderProps) {
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [recommendation, setRecommendation] =
    useState<MealFinderRecommendation | null>(null);

  async function runSearch(searchText: string) {
    const trimmed = searchText.trim();
    if (!trimmed) {
      setError('Enter your craving or budget (e.g. "spicy under ₹60").');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const response = await fetch('/api/gemini/meal-finder', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: trimmed, canteen }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Could not find a matching NMIET meal.');
      }

      setRecommendation(data as MealFinderRecommendation);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    runSearch(query);
  }

  function handleAddRecommended() {
    if (!recommendation) return;
    const matched: MenuItem[] = [];
    for (const rec of recommendation.recommendedItems) {
      const exact = canteen.menuItems.find(
        (m) => m.name.toLowerCase() === rec.name.toLowerCase()
      );
      if (exact) {
        matched.push(exact);
      } else {
        matched.push({
          id: `rec-${rec.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
          name: rec.name,
          price: rec.price,
          category: rec.category,
          available: true,
        });
      }
    }
    onAddItemsToBooking(matched);
  }

  return (
    <section
      id="smart-meal-finder"
      className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4"
    >
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-orange-600">
            Smart AI Meal Finder
          </p>
          <h2 className="font-display text-lg sm:text-xl font-bold text-slate-900 mt-0.5">
            Ask what to eat at NMIET Canteen right now
          </h2>
        </div>

        {recommendation && (
          <button
            type="button"
            onClick={() => setRecommendation(null)}
            className="min-h-[36px] px-2.5 text-xs font-medium text-slate-500 hover:text-slate-900 inline-flex items-center gap-1 cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Clear</span>
          </button>
        )}
      </div>

      <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-2.5">
        <div className="relative flex-1">
          <Search
            className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder='e.g. "spicy snack or meal under ₹60"'
            aria-label="Describe what you want from NMIET Canteen"
            className="w-full min-h-[44px] pl-10 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-orange-500 focus:ring-2 focus:ring-orange-500/20"
          />
        </div>
        <button
          type="submit"
          disabled={loading}
          className="min-h-[44px] px-5 py-2 bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 text-white text-sm font-semibold rounded-xl transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
        >
          {loading ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              <span>Checking...</span>
            </>
          ) : (
            <>
              <span>Suggest Meal</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </>
          )}
        </button>
      </form>

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-slate-500">Try:</span>
        {SAMPLE_PROMPTS.map((sample) => (
          <button
            key={sample}
            type="button"
            onClick={() => {
              setQuery(sample);
              runSearch(sample);
            }}
            disabled={loading}
            className="min-h-[34px] px-3 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {sample}
          </button>
        ))}
      </div>

      {error && (
        <p role="alert" className="text-sm text-red-700 font-medium pt-2 border-t border-slate-100">
          {error}
        </p>
      )}

      {recommendation && !error && (
        <div className="pt-4 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <p className="text-xs font-medium text-orange-600">
              AI Pick · {recommendation.crowdNote}
            </p>
            <h3 className="font-display text-base sm:text-lg font-bold text-slate-900">
              {recommendation.headline}{' '}
              <span className="font-mono tabular-nums text-slate-700">
                (₹{recommendation.totalEstimatedCost})
              </span>
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              {recommendation.reason}
            </p>
          </div>

          <button
            type="button"
            onClick={handleAddRecommended}
            className="min-h-[44px] px-4 py-2 bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold rounded-xl transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-center"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Add to Booking</span>
          </button>
        </div>
      )}
    </section>
  );
}
