(() => {
  if (!document.querySelector('meta[name="serenity-work-recovery"]')) return;
  const minute = 60000;
  const zone = 'America/New_York';
  const localClock = new Intl.DateTimeFormat('en-GB', {
    timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  });
  const tripStages = [
    ['En Route to Pickup', 'to-pickup'], ['Arrived at Pickup', 'at-pickup'],
    ['On Board', 'on-board'], ['En Route to Drop-Off', 'to-drop-off'],
    ['Arrived at Drop-Off', 'at-drop-off'], ['Finished', null],
  ];
  const endedAtPickup = new Set(['No Show', 'Canceled at Door']);

  function timestamp(date, time) {
    if (!Number.isInteger(time) || time < 0 || time >= 1440) return null;
    // Try both Eastern offsets and accept a wall-clock minute only when it maps uniquely.
    const midnight = Date.parse(date + 'T00:00:00Z');
    const candidates = [240, 300].map(offset => midnight + (time + offset) * minute)
      .filter(at => localServiceDate(at) === date && toM(localClock.format(at)) === time);
    return candidates.length === 1 ? candidates[0] : null;
  }

  function tripSegments(day) {
    const segments = [];
    for (const trip of [...day.trips,...(Array.isArray(day.cancellationArchive)?day.cancellationArchive:[])]) {
      const actual = trip.actual;
      if (!actual || typeof actual !== 'object') continue;
      for (let index = 0; index < tripStages.length - 1; index++) {
        const [label, status] = tripStages[index];
        const canceledByParty = ['Canceled by Office','Canceled by Customer'].includes(trip.outcome);
        const next = (index === 1 && (endedAtPickup.has(trip.outcome)||canceledByParty)) || (index === 0 && canceledByParty && !Number.isInteger(actual['Arrived at Pickup'])) ? trip.outcome : tripStages[index + 1][0];
        const start = timestamp(day.serviceDate, actual[label]);
        const end = timestamp(day.serviceDate, actual[next]);
        if (start !== null && end !== null && end > start && end <= Date.now()) segments.push({ start, end, status });
      }
    }
    // Overlapping intervals cannot both describe the driver's status.
    return segments.filter((segment, index) => !segments.some((other, otherIndex) =>
      otherIndex !== index && segment.start < other.end && other.start < segment.end));
  }

  function savedSegments() {
    let backup;
    try { backup = JSON.parse(localStorage.getItem(STORE + '_before_manifest'))?.data; } catch {}
    const candidates = [state, state.events?.at(-1)?.label === 'Clear manifest' ? state.events.at(-1).restore : null, backup];
    const days = new Set();
    const segments = [];
    for (const day of candidates) {
      const date = day?.serviceDate;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date ?? '') || !Number.isFinite(Date.parse(date)) ||
          date > localServiceDate() || days.has(date) || !(day.trips?.length||day.cancellationArchive?.length) ||
          day.clockMode === 'simulation' || day.events?.some(event => event.label === 'Use simulation time')) continue;
      days.add(date);
      segments.push(...tripSegments(day));
    }
    return segments.sort((a, b) => b.end - a.end).slice(0, 400).sort((a, b) => a.start - b.start);
  }

  async function recover() {
    const message = $('workActivityRecovery');
    message.hidden = false;
    message.textContent = 'Checking saved trip times on this device…';
    try {
      const segments = savedSegments();
      if (!segments.length) {
        message.textContent = 'No saved trip times were found on this device.';
        return;
      }
      const response = await fetch('/api/work-activity/recover', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ segments }),
      });
      if (!response.ok) throw Error('Recovery unavailable');
      const { restored } = await response.json();
      message.textContent = restored ? 'Saved trip times are available in Payroll.' :
        'The trip times on this device did not match recent recorded shifts.';
    } catch {
      message.textContent = 'Could not recover trip times. Open Live Driver from Payroll to try again.';
    }
  }

  void recover();
})();
