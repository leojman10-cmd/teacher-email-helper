'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

const GOAL_KEY = 'snapcal.goal';
const MACRO_GOALS_KEY = 'snapcal.macroGoals';
const ENTRIES_PREFIX = 'snapcal.entries.';

function todayKey() {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

function loadGoal() {
  const raw = localStorage.getItem(GOAL_KEY);
  const n = parseInt(raw, 10);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function loadMacroGoals() {
  try {
    const parsed = JSON.parse(localStorage.getItem(MACRO_GOALS_KEY) || 'null');
    if (!parsed) return null;
    const clean = {};
    for (const key of ['protein', 'carbs', 'fat']) {
      const n = parseInt(parsed[key], 10);
      if (!Number.isFinite(n) || n <= 0) return null;
      clean[key] = n;
    }
    return clean;
  } catch {
    return null;
  }
}

function loadEntries(dateKey) {
  try {
    const raw = localStorage.getItem(ENTRIES_PREFIX + dateKey);
    if (!raw) return [];
    return JSON.parse(raw).filter((e) => e.status === 'done');
  } catch {
    return [];
  }
}

function saveEntries(dateKey, entries) {
  try {
    localStorage.setItem(
      ENTRIES_PREFIX + dateKey,
      JSON.stringify(entries.filter((e) => e.status === 'done'))
    );
  } catch {
    // Storage full (thumbnails) — retry without them so counts survive.
    try {
      localStorage.setItem(
        ENTRIES_PREFIX + dateKey,
        JSON.stringify(
          entries
            .filter((e) => e.status === 'done')
            .map(({ thumb, ...rest }) => rest)
        )
      );
    } catch {}
  }
}

function makeThumb(dataUrl, size = 96) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      const side = Math.min(img.width, img.height);
      ctx.drawImage(
        img,
        (img.width - side) / 2,
        (img.height - side) / 2,
        side,
        side,
        0,
        0,
        size,
        size
      );
      resolve(canvas.toDataURL('image/jpeg', 0.6));
    };
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

export default function App() {
  const [view, setView] = useState('loading'); // loading | goal | camera | preview | dashboard
  const [goal, setGoal] = useState(null);
  const [macroGoals, setMacroGoals] = useState(null);
  const [dateKey, setDateKey] = useState('');
  const [entries, setEntries] = useState([]);
  const [photo, setPhoto] = useState(null);
  // Keep full-size images in memory only, for retrying failed analyses.
  const pendingImages = useRef({});

  useEffect(() => {
    const g = loadGoal();
    const mg = loadMacroGoals();
    const dk = todayKey();
    setGoal(g);
    setMacroGoals(mg);
    setDateKey(dk);
    setEntries(loadEntries(dk));
    setView(g && mg ? 'camera' : 'goal');
  }, []);

  // If the app was left open across midnight, roll over to the new day.
  const refreshDay = useCallback(() => {
    const dk = todayKey();
    setDateKey((prev) => {
      if (prev === dk) return prev;
      setEntries(loadEntries(dk));
      return dk;
    });
    return dk;
  }, []);

  useEffect(() => {
    if (dateKey) saveEntries(dateKey, entries);
  }, [entries, dateKey]);

  const analyze = useCallback(async (id, image, details) => {
    try {
      const res = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ image, details }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Analysis failed');
      if (!data.is_food) {
        setEntries((prev) =>
          prev.map((e) =>
            e.id === id
              ? { ...e, status: 'error', error: "Couldn't find food in the photo" }
              : e
          )
        );
        return;
      }
      delete pendingImages.current[id];
      setEntries((prev) =>
        prev.map((e) =>
          e.id === id
            ? {
                ...e,
                status: 'done',
                name: data.name,
                calories: data.calories,
                protein: data.protein_g,
                carbs: data.carbs_g,
                fat: data.fat_g,
              }
            : e
        )
      );
    } catch (err) {
      setEntries((prev) =>
        prev.map((e) =>
          e.id === id
            ? { ...e, status: 'error', error: err.message || 'Analysis failed' }
            : e
        )
      );
    }
  }, []);

  const handleCapture = useCallback((dataUrl) => {
    setPhoto({ image: dataUrl, caption: '' });
    setView('preview');
  }, []);

  const handleSubmit = useCallback(async () => {
    if (!photo) return;
    const dk = refreshDay();
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const thumb = await makeThumb(photo.image);
    pendingImages.current[id] = { image: photo.image, details: photo.caption };
    const entry = {
      id,
      status: 'pending',
      name: photo.caption || 'Analyzing…',
      caption: photo.caption,
      thumb,
      time: new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }),
      calories: 0,
      protein: 0,
      carbs: 0,
      fat: 0,
    };
    setEntries((prev) => [entry, ...prev]);
    setPhoto(null);
    setView('dashboard');
    analyze(id, photo.image, photo.caption);
    void dk;
  }, [photo, analyze, refreshDay]);

  const handleRetry = useCallback(
    (id) => {
      const pending = pendingImages.current[id];
      if (!pending) {
        setEntries((prev) => prev.filter((e) => e.id !== id));
        return;
      }
      setEntries((prev) =>
        prev.map((e) =>
          e.id === id ? { ...e, status: 'pending', error: null } : e
        )
      );
      analyze(id, pending.image, pending.details);
    },
    [analyze]
  );

  const handleRemove = useCallback((id) => {
    delete pendingImages.current[id];
    setEntries((prev) => prev.filter((e) => e.id !== id));
  }, []);

  const handleGoalSave = useCallback(
    ({ calories, protein, carbs, fat }) => {
      const isEdit = goal != null && macroGoals != null;
      localStorage.setItem(GOAL_KEY, String(calories));
      localStorage.setItem(MACRO_GOALS_KEY, JSON.stringify({ protein, carbs, fat }));
      setGoal(calories);
      setMacroGoals({ protein, carbs, fat });
      setView(isEdit ? 'dashboard' : 'camera');
    },
    [goal, macroGoals]
  );

  if (view === 'loading') return null;
  if (view === 'goal')
    return (
      <GoalSetup initial={goal} initialMacros={macroGoals} onSave={handleGoalSave} />
    );
  if (view === 'camera')
    return (
      <CameraScreen
        onCapture={handleCapture}
        onShowDashboard={() => {
          refreshDay();
          setView('dashboard');
        }}
      />
    );
  if (view === 'preview')
    return (
      <PreviewScreen
        photo={photo}
        onCaption={(caption) => setPhoto((p) => ({ ...p, caption }))}
        onRetake={() => {
          setPhoto(null);
          setView('camera');
        }}
        onSubmit={handleSubmit}
      />
    );
  return (
    <Dashboard
      goal={goal}
      macroGoals={macroGoals}
      dateKey={dateKey}
      entries={entries}
      onScan={() => setView('camera')}
      onEditGoal={() => setView('goal')}
      onRetry={handleRetry}
      onRemove={handleRemove}
    />
  );
}

// Default macro split for auto-suggestions: 30% protein / 40% carbs / 30% fat.
function suggestMacros(calories) {
  return {
    protein: Math.round((calories * 0.3) / 4),
    carbs: Math.round((calories * 0.4) / 4),
    fat: Math.round((calories * 0.3) / 9),
  };
}

function GoalSetup({ initial, initialMacros, onSave }) {
  const isEdit = initial != null;
  const [calories, setCalories] = useState(initial ? String(initial) : '');
  const [macros, setMacros] = useState({
    protein: initialMacros ? String(initialMacros.protein) : '',
    carbs: initialMacros ? String(initialMacros.carbs) : '',
    fat: initialMacros ? String(initialMacros.fat) : '',
  });
  // Once the user types their own number for a macro, stop auto-suggesting it.
  const touched = useRef({
    protein: !!initialMacros,
    carbs: !!initialMacros,
    fat: !!initialMacros,
  });

  const handleCalories = (raw) => {
    setCalories(raw);
    const n = parseInt(raw, 10);
    if (!Number.isFinite(n) || n < 500) return;
    const suggested = suggestMacros(n);
    setMacros((prev) => ({
      protein: touched.current.protein ? prev.protein : String(suggested.protein),
      carbs: touched.current.carbs ? prev.carbs : String(suggested.carbs),
      fat: touched.current.fat ? prev.fat : String(suggested.fat),
    }));
  };

  const handleMacro = (key, raw) => {
    touched.current[key] = true;
    setMacros((prev) => ({ ...prev, [key]: raw }));
  };

  const cal = parseInt(calories, 10);
  const p = parseInt(macros.protein, 10);
  const c = parseInt(macros.carbs, 10);
  const f = parseInt(macros.fat, 10);
  const validNum = (n, max) => Number.isFinite(n) && n > 0 && n <= max;
  const valid =
    validNum(cal, 10000) &&
    cal >= 500 &&
    validNum(p, 1000) &&
    validNum(c, 1500) &&
    validNum(f, 1000);

  const MACRO_FIELDS = [
    { key: 'protein', label: 'Protein', color: 'var(--protein)' },
    { key: 'carbs', label: 'Carbs', color: 'var(--carbs)' },
    { key: 'fat', label: 'Fat', color: 'var(--fat)' },
  ];

  return (
    <div className="screen goal-screen">
      <div className="goal-emoji">🥗</div>
      <div className="goal-title">{isEdit ? 'Update your goals' : 'Set your daily goals'}</div>
      <div className="goal-sub">
        {isEdit
          ? 'Change your daily calorie and macro targets.'
          : 'You only do this once. Every day your rings reset and fill up as you eat.'}
      </div>
      <input
        className="goal-input"
        type="number"
        inputMode="numeric"
        placeholder="2000"
        value={calories}
        onChange={(e) => handleCalories(e.target.value)}
        autoFocus
      />
      <div className="goal-sub">calories per day</div>
      <div className="macro-goal-row">
        {MACRO_FIELDS.map(({ key, label, color }) => (
          <div className="macro-goal-field" key={key}>
            <div className="macro-goal-label" style={{ color }}>
              {label}
            </div>
            <input
              className="macro-goal-input"
              type="number"
              inputMode="numeric"
              placeholder="0"
              value={macros[key]}
              onChange={(e) => handleMacro(key, e.target.value)}
            />
            <div className="macro-goal-unit">grams</div>
          </div>
        ))}
      </div>
      {!isEdit && (
        <div className="goal-sub" style={{ fontSize: 13 }}>
          Macro goals are auto-suggested from your calories — tweak them however
          you like.
        </div>
      )}
      <button
        className="goal-save"
        disabled={!valid}
        onClick={() => onSave({ calories: cal, protein: p, carbs: c, fat: f })}
      >
        {isEdit ? 'Save' : "Let's go"}
      </button>
    </div>
  );
}

function CameraScreen({ onCapture, onShowDashboard }) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const fileRef = useRef(null);
  const [cameraFailed, setCameraFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function start() {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
      } catch {
        if (!cancelled) setCameraFailed(true);
      }
    }
    start();
    return () => {
      cancelled = true;
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };
  }, []);

  const snap = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const maxDim = 1024;
    const scale = Math.min(1, maxDim / Math.max(video.videoWidth, video.videoHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
    onCapture(canvas.toDataURL('image/jpeg', 0.8));
  };

  const handleFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxDim = 1024;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        onCapture(canvas.toDataURL('image/jpeg', 0.8));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  return (
    <div className="screen camera-screen">
      {!cameraFailed && (
        <video ref={videoRef} className="camera-video" playsInline muted autoPlay />
      )}
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={handleFile}
      />
      {cameraFailed ? (
        <div className="camera-fallback">
          <div style={{ fontSize: 44 }}>📷</div>
          <div>
            Camera access is unavailable. You can still take a photo with your
            phone&apos;s camera app instead.
          </div>
          <button className="submit-btn" onClick={() => fileRef.current?.click()}>
            Take a photo
          </button>
          <button
            style={{ color: 'var(--text-dim)', fontSize: 15 }}
            onClick={onShowDashboard}
          >
            View today&apos;s progress
          </button>
        </div>
      ) : (
        <div className="camera-overlay">
          <div className="camera-top">
            <div className="camera-hint">Point at your food and snap 📸</div>
            <button className="icon-btn" onClick={onShowDashboard} aria-label="Today's progress">
              📊
            </button>
          </div>
          <div className="camera-bottom">
            <button className="shutter" onClick={snap} aria-label="Take photo" />
          </div>
        </div>
      )}
    </div>
  );
}

function PreviewScreen({ photo, onCaption, onRetake, onSubmit }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(photo?.caption || '');
  const inputRef = useRef(null);

  useEffect(() => {
    if (editing) inputRef.current?.focus();
  }, [editing]);

  if (!photo) return null;

  const commit = () => {
    onCaption(draft.trim());
    setEditing(false);
  };

  return (
    <div className="screen preview-screen">
      <img className="preview-img" src={photo.image} alt="Your food" />
      <div className="preview-overlay" onClick={() => setEditing(true)}>
        {!editing && !photo.caption && (
          <div className="tap-hint">Tap to add details ✏️</div>
        )}
        {!editing && photo.caption && (
          <div className="caption-chip">{photo.caption}</div>
        )}
        <div className="preview-top" onClick={(e) => e.stopPropagation()}>
          <button className="icon-btn" onClick={onRetake} aria-label="Retake">
            ✕
          </button>
        </div>
        <div className="preview-bottom" onClick={(e) => e.stopPropagation()}>
          <button className="submit-btn" onClick={onSubmit}>
            Log it →
          </button>
        </div>
      </div>
      {editing && (
        <div className="caption-editor" onClick={commit}>
          <input
            ref={inputRef}
            className="caption-input"
            placeholder="e.g. grilled chicken caesar, no dressing"
            value={draft}
            maxLength={200}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && commit()}
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </div>
  );
}

function MacroRing({ label, eaten, goal, color }) {
  const R = 30;
  const C = 2 * Math.PI * R;
  const progress = goal > 0 ? Math.min(1, eaten / goal) : 0;
  return (
    <div className="macro-ring">
      <div className="macro-ring-box">
        <svg className="ring-svg" width="76" height="76" viewBox="0 0 76 76">
          <circle
            cx="38"
            cy="38"
            r={R}
            fill="none"
            stroke="var(--ring-track)"
            strokeWidth="7"
          />
          <circle
            className="ring-progress"
            cx="38"
            cy="38"
            r={R}
            fill="none"
            stroke={color}
            strokeWidth="7"
            strokeLinecap="round"
            strokeDasharray={C}
            strokeDashoffset={C * (1 - progress)}
          />
        </svg>
        <div className="macro-ring-center">
          {eaten}
          <span>g</span>
        </div>
      </div>
      <div className="macro-ring-label">{label}</div>
      <div className="macro-ring-goal">of {goal}g</div>
    </div>
  );
}

function Dashboard({ goal, macroGoals, dateKey, entries, onScan, onEditGoal, onRetry, onRemove }) {
  const eaten = entries
    .filter((e) => e.status === 'done')
    .reduce((sum, e) => sum + (e.calories || 0), 0);
  const protein = entries.reduce((s, e) => s + (e.status === 'done' ? e.protein || 0 : 0), 0);
  const carbs = entries.reduce((s, e) => s + (e.status === 'done' ? e.carbs || 0 : 0), 0);
  const fat = entries.reduce((s, e) => s + (e.status === 'done' ? e.fat || 0 : 0), 0);
  const progress = goal ? Math.min(1, eaten / goal) : 0;
  const remaining = Math.max(0, goal - eaten);
  const complete = eaten >= goal;

  const R = 100;
  const C = 2 * Math.PI * R;
  const dateLabel = new Date(dateKey + 'T12:00:00').toLocaleDateString([], {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });

  return (
    <div className="screen dash-screen">
      <div className="dash-inner">
        <div className="dash-header">
          <div>
            <div className="dash-date">{dateLabel}</div>
            <div className="dash-title">Today</div>
          </div>
          <button className="icon-btn" onClick={onEditGoal} aria-label="Edit goal">
            ⚙️
          </button>
        </div>

        <div className="ring-wrap">
          <div className="ring-box">
            <svg className="ring-svg" width="240" height="240" viewBox="0 0 240 240">
              <circle
                cx="120"
                cy="120"
                r={R}
                fill="none"
                stroke="var(--ring-track)"
                strokeWidth="16"
              />
              <circle
                className="ring-progress"
                cx="120"
                cy="120"
                r={R}
                fill="none"
                stroke="var(--accent)"
                strokeWidth="16"
                strokeLinecap="round"
                strokeDasharray={C}
                strokeDashoffset={C * (1 - progress)}
              />
            </svg>
            <div className="ring-center">
              <div className="ring-eaten">{eaten.toLocaleString()}</div>
              <div className="ring-label">of {goal.toLocaleString()} cal</div>
              <div className="ring-remaining">
                {complete ? (
                  <span className="goal-complete">Goal reached! 🎉</span>
                ) : (
                  <>
                    <strong>{remaining.toLocaleString()}</strong> cal to go
                  </>
                )}
              </div>
            </div>
          </div>
          <div className="macro-rings-row">
            <MacroRing
              label="Protein"
              eaten={protein}
              goal={macroGoals?.protein || 0}
              color="var(--protein)"
            />
            <MacroRing
              label="Carbs"
              eaten={carbs}
              goal={macroGoals?.carbs || 0}
              color="var(--carbs)"
            />
            <MacroRing
              label="Fat"
              eaten={fat}
              goal={macroGoals?.fat || 0}
              color="var(--fat)"
            />
          </div>
        </div>

        <div className="eaten-title">Eaten today</div>
        {entries.length === 0 ? (
          <div className="empty-note">
            Nothing logged yet — scan your first meal below.
          </div>
        ) : (
          <div className="entry-list">
            {entries.map((e) => (
              <div className="entry-card" key={e.id}>
                {e.thumb ? (
                  <img className="entry-thumb" src={e.thumb} alt="" />
                ) : (
                  <div className="entry-thumb-placeholder">🍽️</div>
                )}
                <div className="entry-info">
                  <div className="entry-name">
                    {e.status === 'pending' ? e.caption || 'Analyzing…' : e.name}
                  </div>
                  {e.status === 'done' && (
                    <div className="entry-macros">
                      {e.time} · P {e.protein}g · C {e.carbs}g · F {e.fat}g
                    </div>
                  )}
                  {e.status === 'pending' && (
                    <div className="entry-macros">Estimating calories…</div>
                  )}
                  {e.status === 'error' && (
                    <div className="entry-error">{e.error}</div>
                  )}
                </div>
                {e.status === 'pending' && <div className="spinner" />}
                {e.status === 'done' && (
                  <div className="entry-cals">
                    {e.calories} <span>cal</span>
                  </div>
                )}
                {e.status === 'error' && (
                  <>
                    <button className="entry-retry" onClick={() => onRetry(e.id)}>
                      Retry
                    </button>
                    <button
                      className="entry-remove"
                      onClick={() => onRemove(e.id)}
                      aria-label="Remove"
                    >
                      ✕
                    </button>
                  </>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
      <button className="scan-fab" onClick={onScan}>
        📸 Scan food
      </button>
    </div>
  );
}
