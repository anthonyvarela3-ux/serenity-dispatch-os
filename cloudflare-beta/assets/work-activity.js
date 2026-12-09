import { workTaskGroups, workTasks } from './work-tasks.js';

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
  const taskButton = $('driverTaskButton'), taskDialog = $('driverTaskDialog');
  const taskOptions = $('driverTaskOptions'), taskCurrent = $('driverTaskCurrent'), taskEnd = $('driverTaskEnd');
  const key = STORE + '_work_activity_' + session;
  const modes = new Set(['available', 'break', 'assigned-work', 'vehicle-maintenance']);
  const stages = ['available', 'to-pickup', 'at-pickup', 'on-board', 'to-drop-off', 'at-drop-off'];
  let saved;
  try { saved = JSON.parse(localStorage.getItem(key)); } catch {}
  let mode = modes.has(saved?.mode) ? saved.mode : 'available';
  let task = workTasks.get(saved?.task)?.status === mode ? saved.task : null;
  let last = saved?.last ?? null;
  let lastTask = saved?.lastTask ?? null;
  let lastRun = saved?.lastRun ?? null;
  let pending = Array.isArray(saved?.pending) ? saved.pending : [];
  let busy = false, retry = null, retryMs = 3000;

  function save() {
    try { localStorage.setItem(key, JSON.stringify({ mode, task, last, lastTask, lastRun, pending })); } catch {}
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

  function runCode(trip) {
    return typeof trip?.id === 'string' && /^F-\d{3,8}$/.test(trip.id) ? trip.id : null;
  }

  function queue(status, taskId, run) {
    pending.push({ id: crypto.randomUUID(), at: Math.max(Date.now(), payrollShift?.started ?? 0), status,
      ...(taskId ? {task: taskId} : {}), ...(run ? {run} : {}) });
  }

  function finishRun(trip) {
    if (!workClockRunning || !usesDeviceTime() || previewingServiceDay() ||
        (state.serviceDate && state.serviceDate !== localServiceDate())) return;
    queue('finished-run', null, runCode(trip));
    save();
  }

  function capture() {
    if (!workClockRunning) return;
    const realTime = usesDeviceTime() && !previewingServiceDay();
    const currentManifest = !state.serviceDate || state.serviceDate === localServiceDate();
    const trip = realTime && currentManifest && (currentRide() ?? state.trips.find(t => !t.outcome && t.status > 0 && t.status < 3));
    if (trip) {
      mode = 'available';
      task = null;
    }
    picker.value = mode;
    control.hidden = taskButton.hidden = !realTime || Boolean(trip);
    if (taskButton.hidden && taskDialog.open) taskDialog.close();
    taskButton.textContent = task ? workTasks.get(task).label + ' ◇' : 'What are you doing? ◇';
    const status = !realTime ? 'unrecorded' : trip ? stages[trip.status] : mode;
    const taskId = realTime && !trip ? task : null;
    const run = runCode(trip);
    if (!status) return;
    if (last !== status || lastTask !== taskId || lastRun !== run) {
      queue(status, taskId, run);
      last = status;
      lastTask = taskId;
      lastRun = run;
      save();
    }
    void flush();
  }

  picker.addEventListener('change', () => {
    if (taskButton.hidden || !modes.has(picker.value)) return;
    mode = picker.value;
    task = null;
    capture();
  });

  function chooseTask(taskId) {
    if (taskButton.hidden) return;
    task = taskId;
    mode = workTasks.get(taskId)?.status ?? 'available';
    taskDialog.close();
    capture();
  }

  for (const { label, tasks } of workTaskGroups) {
    const group = document.createElement('fieldset');
    const title = document.createElement('legend');
    title.textContent = label;
    group.append(title);
    for (const [id, name] of Object.entries(tasks)) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'btn';
      button.textContent = name;
      button.addEventListener('click', () => chooseTask(id));
      group.append(button);
    }
    taskOptions.append(group);
  }

  function openTasks() {
    if (taskButton.hidden || taskDialog.open) return;
    taskCurrent.textContent = task ? 'In progress · ' + workTasks.get(task).label : '';
    taskCurrent.hidden = !task;
    taskEnd.hidden = mode === 'available';
    taskDialog.showModal();
  }

  installHold(taskButton, openTasks);
  taskButton.addEventListener('click', openTasks);
  taskEnd.addEventListener('click', () => chooseTask(null));
  $('driverTaskClose').addEventListener('click', () => taskDialog.close());
  window.addEventListener('online', () => void flush());
  window.addEventListener('pagehide', () => void flush());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') capture();
  });
  workActivityController = { capture, finishRun };
  if (workClockRunning) capture();
  else void flush();
})();
