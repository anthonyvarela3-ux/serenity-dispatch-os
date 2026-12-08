(() => {
  if (!workClockRunning && !workClockFinished) return;
  const session = document.querySelector('meta[name="serenity-work-activity"]')?.content;
  const feedback = $('workActivitySync');
  if (!session) {
    if (workClockRunning) {
      feedback.hidden = false;
      feedback.textContent = 'Reopen Live Driver from Serenity Home to start the activity timeline for this shift.';
    }
    return;
  }

  const control = $('workActivityControl'), picker = $('workActivityStatus');
  const maintenance = $('vehicleMaintenanceStatus');
  const key = STORE + '_work_activity_' + session;
  const modes = new Set(['available', 'break', 'assigned-work', 'vehicle-maintenance']);
  const stages = ['available', 'to-pickup', 'at-pickup', 'on-board', 'to-drop-off', 'at-drop-off'];
  let saved;
  try { saved = JSON.parse(localStorage.getItem(key)); } catch {}
  let mode = modes.has(saved?.mode) ? saved.mode : 'available';
  let last = saved?.last ?? null;
  let pending = Array.isArray(saved?.pending) ? saved.pending : [];
  let busy = false, retry = null, retryMs = 3000;

  function save() {
    try { localStorage.setItem(key, JSON.stringify({ mode, last, pending })); } catch {}
  }

  async function flush() {
    if (busy || !pending.length) return;
    clearTimeout(retry);
    retry = null;
    busy = true;
    const batch = pending.slice(0, 120);
    let failed = false;
    try {
      const response = await fetch('/api/work-activity', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin',
        body: JSON.stringify({ session, events: batch }), keepalive: true,
      });
      if (!response.ok) {
        if (response.status < 500) {
          feedback.hidden = false;
          feedback.textContent = 'Activity sync paused. Reopen Live Driver from Serenity Home to retry.';
          return;
        }
        throw Error('Activity temporarily unavailable');
      }
      const ids = new Set(batch.map(event => event.id));
      pending = pending.filter(event => !ids.has(event.id));
      save();
      retryMs = 3000;
      feedback.hidden = true;
    } catch {
      failed = true;
      feedback.hidden = false;
      feedback.textContent = 'Waiting to sync work activity.';
      retry = setTimeout(flush, retryMs);
      retryMs = Math.min(60000, retryMs * 2);
    } finally { busy = false; }
    if (!failed && pending.length) void flush();
  }

  function queue(status) {
    pending.push({ id: crypto.randomUUID(), at: Math.max(Date.now(), payrollShift?.started ?? 0), status });
  }

  function finishRun() {
    if (!workClockRunning || !usesDeviceTime() || previewingServiceDay() ||
        (state.serviceDate && state.serviceDate !== localServiceDate())) return;
    queue('finished-run');
    save();
  }

  function capture() {
    if (!workClockRunning) return;
    const realTime = usesDeviceTime() && !previewingServiceDay();
    const currentManifest = !state.serviceDate || state.serviceDate === localServiceDate();
    const trip = realTime && currentManifest && (currentRide() ?? state.trips.find(t => !t.outcome && t.status > 0 && t.status < 3));
    if (trip) mode = 'available';
    picker.value = mode;
    control.hidden = maintenance.hidden = !realTime || Boolean(trip);
    maintenance.textContent = mode === 'vehicle-maintenance' ? 'End Vehicle Maintenance' : 'Vehicle Maintenance';
    const status = !realTime ? 'unrecorded' : trip ? stages[trip.status] : mode;
    if (!status) return;
    if (last !== status) {
      queue(status);
      last = status;
      save();
    }
    void flush();
  }

  picker.addEventListener('change', () => {
    if (!modes.has(picker.value)) return;
    mode = picker.value;
    capture();
  });
  maintenance.addEventListener('click', () => {
    if (maintenance.hidden) return;
    mode = mode === 'vehicle-maintenance' ? 'available' : 'vehicle-maintenance';
    capture();
  });
  window.addEventListener('online', () => void flush());
  window.addEventListener('pagehide', () => void flush());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') capture();
  });
  workActivityController = { capture, finishRun };
  if (workClockRunning) capture();
  else void flush();
})();
