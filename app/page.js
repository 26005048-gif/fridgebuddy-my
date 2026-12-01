'use client';

import { useState, useRef, useEffect } from 'react';
import {
  CATEGORIES,
  EQUIPMENT_OPTIONS,
  STYLE_OPTIONS,
  URGENCY_STYLES,
  URGENCY_LABELS,
  CUISINE_OPTIONS,
  addDays,
  daysLeft,
  urgencyLevel,
  makeItem,
  expiryDateForItem,
  sampleItems,
} from '@/lib/fridge';

const STORAGE_KEY = 'fridgebuddy-state-v1';

// Visual explanations of what the impact numbers actually mean.
const MONEY_MILESTONES = [
  { value: 10, label: ' 🍜 5 mamak meals' },
  { value: 25, label: ' 🐔 one whole chicken' },
  { value: 50, label: ' 🛒 a week of veggie groceries' },
  { value: 100, label: ' 🎉 a full trolley run' },
];
const WASTE_MILESTONES = [
  { value: 1, label: ' 🍞 a loaf of bread' },
  { value: 3, label: ' 🍉 a whole watermelon' },
  { value: 5, label: ' 🛍️ one full plastic bag of food' },
  { value: 10, label: ' 📦 a grocery box' },
];

function ImpactDetails({ impact }) {
  const [expanded, setExpanded] = useState(false);

  return (
    <div className="mt-3">
      <button
        onClick={() => setExpanded((e) => !e)}
        className="w-full bg-white/15 hover:bg-white/25 rounded-xl py-2 text-[12px] font-semibold text-white transition"
      >
        {expanded ? '▲ Hide impact details' : '▼ View impact details'}
      </button>

      {expanded && <ImpactStats impact={impact} />}
    </div>
  );
}

function ImpactStats({ impact }) {
  if (!impact) return null;
  const { savedRM, wasteKg, mealsCooked } = impact;

  const moneyNext = MONEY_MILESTONES.find((m) => savedRM < m.value);
  const moneyPrev = [...MONEY_MILESTONES].reverse().find((m) => savedRM >= m.value);
  const moneyBase = moneyPrev ? moneyPrev.value : 0;
  const moneyNextVal = moneyNext ? moneyNext.value : MONEY_MILESTONES[MONEY_MILESTONES.length - 1].value;
  const moneyPct = Math.min(100, Math.round(((savedRM - moneyBase) / (moneyNextVal - moneyBase)) * 100));

  const wasteNext = WASTE_MILESTONES.find((m) => wasteKg < m.value);
  const wastePrev = [...WASTE_MILESTONES].reverse().find((m) => wasteKg >= m.value);
  const wasteBase = wastePrev ? wastePrev.value : 0;
  const wasteNextVal = wasteNext ? wasteNext.value : WASTE_MILESTONES[WASTE_MILESTONES.length - 1].value;
  const wastePct = Math.min(100, Math.round(((wasteKg - wasteBase) / (wasteNextVal - wasteBase)) * 100));

  // Rough CO2e: 1 kg of avoided food waste ≈ 2.5 kg CO2e
  const co2 = (wasteKg * 2.5).toFixed(1);

  return (
    <div className="mt-2 bg-white/10 rounded-xl p-3 text-left">
      <div className="text-[11px] text-emerald-100 leading-relaxed">
        Each recipe card estimates how much you'd have thrown away: based on typical
        Malaysian prices and portion weights of the ingredients it used. Tap
        <span className="font-semibold"> &quot;I Cooked This!&quot; </span>to bank those savings here.
      </div>

      <div className="mt-2.5">
        <div className="flex justify-between text-[11px] text-emerald-100 mb-1">
          <span>
            RM {savedRM.toFixed(2)} ≈ {moneyNext ? `next: ${moneyNext.label}` : 'you cleared every milestone! 🏆'}
          </span>
          <span>{moneyPct}%</span>
        </div>
        <div className="h-2.5 bg-white/20 rounded-full overflow-hidden">
          <div className="h-full bg-amber-400 rounded-full transition-all duration-500" style={{ width: `${moneyPct}%` }} />
        </div>
      </div>

      <div className="mt-2.5">
        <div className="flex justify-between text-[11px] text-emerald-100 mb-1">
          <span>
            {wasteKg.toFixed(1)} kg ≈ {wasteNext ? `next: ${wasteNext.label}` : 'all milestones cleared! 🏆'}
          </span>
          <span>{wastePct}%</span>
        </div>
        <div className="h-2.5 bg-white/20 rounded-full overflow-hidden">
          <div className="h-full bg-emerald-300 rounded-full transition-all duration-500" style={{ width: `${wastePct}%` }} />
        </div>
      </div>

      <div className="mt-2.5 grid grid-cols-3 gap-2 text-center">
        <div className="bg-white/10 rounded-lg py-1.5">
          <div className="text-sm font-bold">{co2} kg</div>
          <div className="text-[10px] text-emerald-100">CO₂e avoided 🌍</div>
        </div>
        <div className="bg-white/10 rounded-lg py-1.5">
          <div className="text-sm font-bold">{mealsCooked > 0 ? (savedRM / mealsCooked).toFixed(2) : '0'}</div>
          <div className="text-[10px] text-emerald-100">RM / meal 📊</div>
        </div>
        <div className="bg-white/10 rounded-lg py-1.5">
          <div className="text-sm font-bold">{mealsCooked > 0 ? ((wasteKg * 1000) / mealsCooked).toFixed(0) : '0'} g</div>
          <div className="text-[10px] text-emerald-100">saved / meal ⚖️</div>
        </div>
      </div>
    </div>
  );
}

function loadState() {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {}
  return null;
}

export default function Home() {
  const [hydrated, setHydrated] = useState(false);
  const [items, setItems] = useState([]);
  const [selected, setSelected] = useState({});
  const [impact, setImpact] = useState({ savedRM: 0, wasteKg: 0, mealsCooked: 0 });
  const [equipment, setEquipment] = useState('full-kitchen');
  const [style, setStyle] = useState(['quick']); // multi-select: quick / family / halal
  const [cuisine, setCuisine] = useState('malaysian');
  const [recipes, setRecipes] = useState(null);
  const [loadingRecipes, setLoadingRecipes] = useState(false);
  const [aiStatus, setAiStatus] = useState(null);
  const [toast, setToast] = useState(null);

  // Add-method state
  const [activeTab, setActiveTab] = useState('quick'); // quick | scan | manual
  const [scanOpen, setScanOpen] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [scanPreview, setScanPreview] = useState(null);
  const [scanResults, setScanResults] = useState(null); // editable rows
  const [scanError, setScanError] = useState(null);
  const [manualName, setManualName] = useState('');
  const [manualDate, setManualDate] = useState(addDays(new Date(), 5));
  const [manualCategory, setManualCategory] = useState('Others');
  const fileRef = useRef(null);

  // Load persisted state on mount (first visit gets 4 sample items)
  useEffect(() => {
    const saved = loadState();
    if (saved) {
      setItems(saved.items || []);
      setImpact(saved.impact || { savedRM: 0, wasteKg: 0, mealsCooked: 0 });
    } else {
      setItems(sampleItems());
    }
    setHydrated(true);
    fetch('/api/ai-status')
      .then((r) => r.json())
      .then(setAiStatus)
      .catch(() => setAiStatus({ configured: false }));
  }, []);

  // Persist everything
  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ items, impact }));
    } catch {}
  }, [items, impact, hydrated]);

  function showToast(msg) {
    setToast(msg);
    setTimeout(() => setToast(null), 2500);
  }

  // ------- Inventory: sorted by days left, expired/soon first -------
  const sortedItems = [...items].sort((a, b) => daysLeft(a.expiry) - daysLeft(b.expiry));
  const selectedItems = sortedItems.filter((i) => selected[i.id]);

  function toggleItem(id) {
    setSelected((s) => ({ ...s, [id]: !s[id] }));
  }

  function selectTop3Expiring() {
    const next = {};
    sortedItems.slice(0, 3).forEach((i) => (next[i.id] = true));
    setSelected(next);
    showToast('Selected the 3 items expiring soonest 🕐');
  }

  function addItems(newItems) {
    setItems((prev) => [...prev, ...newItems]);
  }

  function removeItem(id) {
    setItems((prev) => prev.filter((i) => i.id !== id));
    setSelected((s) => {
      const n = { ...s };
      delete n[id];
      return n;
    });
  }

  function updateItemExpiry(id, expiry) {
    setItems((prev) => prev.map((i) => (i.id === id ? { ...i, expiry } : i)));
  }

  // ------- Method A: AI Scan -------
  function openScan() {
    setScanOpen(true);
    setScanPreview(null);
    setScanResults(null);
    setScanError(null);
  }

  async function handleScanFile(file) {
    if (!file) return;
    setScanPreview(URL.createObjectURL(file));
    setScanning(true);
    setScanError(null);
    setScanResults(null);
    try {
      const base64 = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(',')[1]);
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      const res = await fetch('/api/scan-ingredients', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageBase64: base64, imageMime: file.type }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Scan failed');
      if (!data.items || data.items.length === 0) throw new Error('No food items found in the image');
      setScanResults(data.items.map((it, idx) => ({ ...it, _key: idx, _keep: true })));
    } catch (err) {
      setScanError(err.message);
    } finally {
      setScanning(false);
    }
  }

  function confirmScanAdd() {
    const kept = scanResults
      .filter((r) => r._keep)
      .map((r) => makeItem(r.name, r.expiry, r.category));
    if (kept.length === 0) return;
    addItems(kept);
    setScanOpen(false);
    showToast(`Added ${kept.length} item${kept.length > 1 ? 's' : ''} to your fridge 🧊`);
  }

  // ------- Method C: Manual -------
  function addManual() {
    if (!manualName.trim()) return;
    addItems([makeItem(manualName.trim(), manualDate, manualCategory)]);
    setManualName('');
    setManualDate(addDays(new Date(), 5));
    showToast('Added to fridge 🧊');
  }

  // ------- Recipe generation -------
  async function generateRecipes() {
    if (selectedItems.length === 0) {
      showToast('Select at least one ingredient first ☑️');
      return;
    }
    setLoadingRecipes(true);
    setRecipes(null);
    try {
      const res = await fetch('/api/generate-recipes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ingredients: selectedItems.map((i) => ({ name: i.name, daysLeft: daysLeft(i.expiry) })),
          equipment,
          styles: style,
          cuisine,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to generate recipes');
      setRecipes(data.recipes);
    } catch (err) {
      showToast(`⚠️ ${err.message}`);
    } finally {
      setLoadingRecipes(false);
    }
  }

  // ------- "I Cooked This!" -------
  function cookedThis(recipe) {
    const usedNames = recipe.usedExpiringItems.map((n) => n.toLowerCase());
    const removedIds = new Set(
      selectedItems.filter((i) => usedNames.some((n) => i.name.toLowerCase().includes(n) || n.includes(i.name.toLowerCase()))).map((i) => i.id)
    );
    const fallback = removedIds.size === 0 && selectedItems.length > 0 ? selectedItems.map((i) => i.id) : [];
    const idsToRemove = new Set([...removedIds, ...fallback]);

    setItems((prev) => prev.filter((i) => !idsToRemove.has(i.id)));
    setSelected({});
    setImpact((prev) => ({
      savedRM: Math.round((prev.savedRM + (recipe.estimatedSavingsRM || 0)) * 100) / 100,
      wasteKg: Math.round((prev.wasteKg + (recipe.estimatedWasteSavedKg || 0)) * 100) / 100,
      mealsCooked: prev.mealsCooked + 1,
    }));
    setRecipes(null);
    showToast(`Yum! Removed used ingredients and logged your savings 💚`);
  }

  if (!hydrated) {
    return <div className="min-h-screen flex items-center justify-center text-emerald-700">Loading FridgeBuddy…</div>;
  }

  return (
    <main className="max-w-3xl mx-auto px-4 pb-16">
      {/* ---------- Header + Impact Dashboard ---------- */}
      <header className="sticky top-0 z-30 bg-emerald-600 text-white -mx-4 px-4 pt-5 pb-4 rounded-b-2xl shadow-lg">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold">🧊 FridgeBuddy MY</h1>
            <p className="text-emerald-100 text-sm">Smart Meal &amp; Expiry Saver</p>
          </div>
          {aiStatus && !aiStatus.configured && (
            <span className="text-xs bg-amber-400 text-amber-900 px-2 py-1 rounded-full font-medium">
              Demo mode (no API key)
            </span>
          )}
        </div>
        <div className="mt-3 grid grid-cols-3 gap-2 text-center">
          <div className="bg-white/15 rounded-xl py-2">
            <div className="text-lg font-bold">RM {impact.savedRM.toFixed(2)}</div>
            <div className="text-[11px] text-emerald-100">Saved 💰</div>
          </div>
          <div className="bg-white/15 rounded-xl py-2">
            <div className="text-lg font-bold">{impact.wasteKg.toFixed(1)} kg</div>
            <div className="text-[11px] text-emerald-100">Waste Avoided 🌱</div>
          </div>
          <div className="bg-white/15 rounded-xl py-2">
            <div className="text-lg font-bold">{impact.mealsCooked}</div>
            <div className="text-[11px] text-emerald-100">Meals Cooked 🍽️</div>
          </div>
        </div>
        {impact.mealsCooked > 0 && <ImpactDetails impact={impact} />}
      </header>

      {toast && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 bg-gray-900 text-white text-sm px-4 py-2 rounded-full shadow-lg">
          {toast}
        </div>
      )}

      {/* ---------- Add Ingredients ---------- */}
      <section className="mt-6">
        <h2 className="text-lg font-bold text-gray-800 mb-2">1. Add Ingredients</h2>
        <div className="flex gap-2 mb-3">
          {[
            ['scan', '📸 AI Scan'],
            ['quick', '⚡ Quick Tap'],
            ['manual', '✏️ Manual'],
          ].map(([id, label]) => (
            <button
              key={id}
              onClick={() => setActiveTab(id)}
              className={`flex-1 py-2 rounded-xl text-sm font-semibold border transition ${
                activeTab === id
                  ? 'bg-emerald-500 text-white border-emerald-500'
                  : 'bg-white text-gray-600 border-gray-200 hover:border-emerald-300'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Method A — AI Scan */}
        {activeTab === 'scan' && (
          <div className="bg-white rounded-2xl border border-gray-200 p-4">
            <p className="text-sm text-gray-500 mb-3">
              Upload or snap a grocery receipt (Lotus&apos;s, Jaya Grocer, 99 Speedmart…) or your fridge — AI extracts
              the food items with expiry estimates.
            </p>
            <button
              onClick={openScan}
              className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-semibold py-3 rounded-xl"
            >
              📸 Upload / Scan Receipt or Fridge Photo
            </button>
          </div>
        )}

        {/* Method B — Quick Tap */}
        {activeTab === 'quick' && (
          <div className="bg-white rounded-2xl border border-gray-200 p-4 space-y-4">
            {CATEGORIES.map((cat) => (
              <div key={cat.name}>
                <div className="text-sm font-semibold text-gray-700 mb-1.5">
                  {cat.emoji} {cat.name}
                </div>
                <div className="flex flex-wrap gap-2">
                  {cat.items.map((item) => (
                    <button
                      key={item}
                      onClick={() => {
                        addItems([makeItem(item, expiryDateForItem(cat.name, item), cat.name)]);
                        showToast(`${item} added (${cat.name.toLowerCase()}) 🧊`);
                      }}
                      className="text-sm bg-stone-100 hover:bg-emerald-100 hover:text-emerald-800 border border-gray-200 hover:border-emerald-300 px-3 py-1.5 rounded-full transition"
                    >
                      + {item}
                    </button>
                  ))}
                </div>
              </div>
            ))}
            <p className="text-xs text-gray-400">Tap any item to add it instantly with a smart default expiry date.</p>
          </div>
        )}

        {/* Method C — Manual */}
        {activeTab === 'manual' && (
          <div className="bg-white rounded-2xl border border-gray-200 p-4 space-y-3">
            <input
              value={manualName}
              onChange={(e) => setManualName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && addManual()}
              placeholder="e.g. Sambal Ikan Bilis"
              className="w-full border border-gray-300 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-400"
            />
            <div className="flex gap-2">
              <select
                value={manualCategory}
                onChange={(e) => setManualCategory(e.target.value)}
                className="border border-gray-300 rounded-xl px-3 py-2.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-400"
              >
                {CATEGORIES.map((c) => (
                  <option key={c.name} value={c.name}>
                    {c.emoji} {c.name}
                  </option>
                ))}
                <option value="Others">📦 Others</option>
              </select>
              <input
                type="date"
                value={manualDate}
                onChange={(e) => setManualDate(e.target.value)}
                className="flex-1 border border-gray-300 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-400"
              />
            </div>
            <button
              onClick={addManual}
              className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-semibold py-2.5 rounded-xl"
            >
              Add to Fridge
            </button>
          </div>
        )}
      </section>

      {/* ---------- Inventory ---------- */}
      <section className="mt-8">
        <div className="flex items-center justify-between mb-2">
          <h2 className="text-lg font-bold text-gray-800">2. My Fridge ({items.length})</h2>
          <button
            onClick={selectTop3Expiring}
            className="text-xs font-semibold bg-amber-100 text-amber-800 border border-amber-300 px-3 py-1.5 rounded-full hover:bg-amber-200"
          >
            ⚡ Select Top 3 Expiring
          </button>
        </div>
        <p className="text-xs text-gray-500 mb-3">
          Sorted by expiry — most urgent first. Tick items you want to cook now.
        </p>

        {items.length === 0 ? (
          <div className="bg-white rounded-2xl border-2 border-dashed border-gray-200 p-8 text-center text-gray-400">
            Your fridge is empty! Add some ingredients above 🥬
          </div>
        ) : (
          <ul className="space-y-2">
            {sortedItems.map((item) => {
              const dl = daysLeft(item.expiry);
              const urgency = urgencyLevel(dl);
              return (
                <li
                  key={item.id}
                  className={`bg-white rounded-xl border p-3 flex items-center gap-3 transition ${
                    selected[item.id] ? 'ring-2 ring-emerald-400 border-emerald-300' : 'border-gray-200'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={Boolean(selected[item.id])}
                    onChange={() => toggleItem(item.id)}
                    className="w-5 h-5 accent-emerald-600 shrink-0"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="font-medium text-sm truncate">{item.name}</div>
                    <div className="text-xs text-gray-400 flex items-center gap-1">
                      {item.category} ·
                      <label className="sr-only">Expiry for {item.name}</label>
                      <input
                        type="date"
                        value={item.expiry}
                        onChange={(e) => updateItemExpiry(item.id, e.target.value)}
                        className="text-xs text-gray-500 bg-stone-50 border border-gray-200 hover:border-emerald-300 rounded-md px-1 py-0.5 cursor-pointer"
                        title="Click to edit expiry date"
                      />
                    </div>
                  </div>
                  <span className={`text-[11px] font-semibold px-2 py-1 rounded-full border whitespace-nowrap ${URGENCY_STYLES[urgency]}`}>
                    {dl < 0 ? `${-dl}d overdue ⚠️` : dl === 0 ? 'Today' : `${dl} day${dl > 1 ? 's' : ''} left`}
                  </span>
                  <button
                    onClick={() => removeItem(item.id)}
                    className="text-gray-300 hover:text-red-500 text-lg leading-none px-1"
                    title="Remove"
                  >
                    ×
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        <div className="flex gap-3 mt-2 text-[11px] text-gray-500">
          <span><span className="inline-block w-2.5 h-2.5 rounded-full bg-red-400 mr-1"></span>Today/Tomorrow</span>
          <span><span className="inline-block w-2.5 h-2.5 rounded-full bg-amber-400 mr-1"></span>2–3 days</span>
          <span><span className="inline-block w-2.5 h-2.5 rounded-full bg-emerald-400 mr-1"></span>4+ days</span>
        </div>
      </section>

      {/* ---------- Cooking Setup ---------- */}
      <section className="mt-8">
        <h2 className="text-lg font-bold text-gray-800 mb-2">3. How Will You Cook?</h2>
        <div className="bg-white rounded-2xl border border-gray-200 p-4 space-y-4">
          <div>
            <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1.5">Equipment</div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {EQUIPMENT_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  onClick={() => setEquipment(opt.id)}
                  className={`text-xs font-semibold py-2.5 px-2 rounded-xl border transition ${
                    equipment === opt.id
                      ? 'bg-emerald-500 text-white border-emerald-500'
                      : 'bg-stone-50 text-gray-600 border-gray-200 hover:border-emerald-300'
                  }`}
                >
                  {opt.emoji} {opt.label}
                </button>
              ))}
            </div>
          </div>
          <div>
            <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1.5">
              Dietary / Style <span className="normal-case font-normal">(can pick more than one)</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {STYLE_OPTIONS.map((opt) => {
                const active = style.includes(opt.id);
                return (
                  <button
                    key={opt.id}
                    onClick={() =>
                      setStyle((prev) =>
                        prev.includes(opt.id) ? prev.filter((s) => s !== opt.id) : [...prev, opt.id]
                      )
                    }
                    className={`text-xs font-semibold py-2.5 px-2 rounded-xl border transition ${
                      active
                        ? 'bg-amber-400 text-amber-900 border-amber-400'
                        : 'bg-stone-50 text-gray-600 border-gray-200 hover:border-amber-300'
                    }`}
                  >
                    {active ? '✓ ' : ''}{opt.emoji} {opt.label}
                  </button>
                );
              })}
            </div>
            {style.length === 0 && (
              <p className="text-[11px] text-gray-400 mt-1.5">No style selected — the AI will use a normal home-cooked style.</p>
            )}
          </div>
          <div>
            <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1.5">Cuisine</div>
            <div className="flex flex-wrap gap-2">
              {CUISINE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  onClick={() => setCuisine(opt.id)}
                  className={`text-xs font-semibold py-2 px-3 rounded-full border transition ${
                    cuisine === opt.id
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-stone-50 text-gray-600 border-gray-200 hover:border-emerald-300'
                  }`}
                >
                  {opt.emoji} {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <button
          onClick={generateRecipes}
          disabled={loadingRecipes}
          className="mt-3 w-full bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-bold py-3.5 rounded-2xl shadow"
        >
          {loadingRecipes ? '👨‍🍳 Asking the AI chef…' : `🤖 Generate 2 Malaysian Recipes (${selectedItems.length} selected)`}
        </button>
      </section>

      {/* ---------- Recipes ---------- */}
      {recipes && (
        <section className="mt-8">
          <h2 className="text-lg font-bold text-gray-800 mb-2">4. Tonight&apos;s Menu 🍛</h2>
          <div className="space-y-4">
            {recipes.map((r, idx) => (
              <div key={idx} className="bg-white rounded-2xl border border-gray-200 p-5 shadow-sm">
                <h3 className="text-xl font-bold text-emerald-800">{r.title}</h3>
                {r.fallback && (
                  <span className="inline-block mt-1 text-[10px] font-semibold bg-stone-100 text-gray-500 border border-gray-200 px-2 py-0.5 rounded-full">
                    Offline demo recipe — add ILMU_API_KEY for AI-generated ones
                  </span>
                )}
                <div className="flex flex-wrap gap-2 mt-2 text-[11px] font-semibold">
                  <span className="bg-stone-100 text-gray-600 px-2 py-1 rounded-full">⏱️ {r.prepTime}</span>
                  <span className="bg-stone-100 text-gray-600 px-2 py-1 rounded-full">🔧 {r.equipmentUsed}</span>
                  <span className="bg-emerald-50 text-emerald-700 px-2 py-1 rounded-full">💰 RM {r.estimatedSavingsRM.toFixed(2)} saved</span>
                  <span className="bg-amber-50 text-amber-700 px-2 py-1 rounded-full">🌱 {r.estimatedWasteSavedKg.toFixed(2)} kg waste saved</span>
                </div>
                {r.usedExpiringItems.length > 0 && (
                  <p className="text-xs text-gray-500 mt-3">
                    <span className="font-semibold text-red-500">Uses expiring:</span> {r.usedExpiringItems.join(', ')}
                  </p>
                )}
                {r.pantryStaplesNeeded.length > 0 && (
                  <p className="text-xs text-gray-500 mt-1">
                    <span className="font-semibold">Pantry staples:</span> {r.pantryStaplesNeeded.join(', ')}
                  </p>
                )}
                <ol className="mt-3 space-y-2 list-decimal list-inside text-sm text-gray-700">
                  {r.instructions.map((step, i) => (
                    <li key={i} className="pl-1">{step}</li>
                  ))}
                </ol>
                <button
                  onClick={() => cookedThis(r)}
                  className="mt-4 w-full bg-amber-400 hover:bg-amber-500 text-amber-900 font-bold py-2.5 rounded-xl"
                >
                  ✅ I Cooked This! (removes used items &amp; logs savings)
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* ---------- Scan Confirmation Modal ---------- */}
      {scanOpen && (
        <div className="fixed inset-0 z-40 bg-black/50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl p-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-bold text-lg">📸 AI Scan Results</h3>
              <button onClick={() => setScanOpen(false)} className="text-gray-400 hover:text-gray-600 text-xl">×</button>
            </div>

            <label className="block cursor-pointer">
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={(e) => handleScanFile(e.target.files?.[0])}
              />
              <div className="border-2 border-dashed border-emerald-300 rounded-2xl py-8 text-center text-sm text-emerald-700 bg-emerald-50 hover:bg-emerald-100 transition">
                {scanPreview ? (
                  <img src={scanPreview} alt="preview" className="max-h-40 mx-auto rounded-lg" />
                ) : scanning ? (
                  '🔍 Analyzing image with AI…'
                ) : (
                  <>Tap to take a photo or choose an image<br /><span className="text-xs text-emerald-500">Receipt or fridge photo</span></>
                )}
              </div>
            </label>

            {scanError && (
              <div className="mt-3 text-sm bg-red-50 text-red-600 border border-red-200 rounded-xl px-3 py-2">
                {scanError}
                {aiStatus && !aiStatus.configured && ' — set ILMU_API_KEY in .env.local to enable AI scanning.'}
              </div>
            )}

            {scanResults && scanResults.length > 0 && (
              <>
                <p className="text-xs text-gray-500 mt-4 mb-2">Review, untick anything wrong, adjust dates, then add:</p>
                <ul className="space-y-2">
                  {scanResults.map((row, i) => (
                    <li key={row._key} className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={row._keep}
                        onChange={() =>
                          setScanResults((rs) => rs.map((r, j) => (j === i ? { ...r, _keep: !r._keep } : r)))
                        }
                        className="w-4 h-4 accent-emerald-600"
                      />
                      <span className="flex-1 truncate">{row.name}</span>
                      <input
                        type="date"
                        value={row.expiry}
                        onChange={(e) =>
                          setScanResults((rs) => rs.map((r, j) => (j === i ? { ...r, expiry: e.target.value } : r)))
                        }
                        className="border border-gray-300 rounded-lg px-2 py-1 text-xs"
                      />
                    </li>
                  ))}
                </ul>
                <button
                  onClick={confirmScanAdd}
                  className="mt-4 w-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-3 rounded-xl"
                >
                  Add {scanResults.filter((r) => r._keep).length} Item(s) to Fridge
                </button>
              </>
            )}
          </div>
        </div>
      )}

      <footer className="mt-12 text-center text-xs text-gray-400">
        FridgeBuddy MY · Reduce food waste, one Malaysian meal at a time 🇲🇾
      </footer>
    </main>
  );
}
