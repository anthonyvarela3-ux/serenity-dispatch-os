(() => {
  const $ = id => document.getElementById(id);
  const dialog = $('gasDialog'), open = $('findGas'), status = $('gasStatus'),
    results = $('gasResults'), grade = $('gasGrade'), refresh = $('gasRefresh'), list = $('gasStations');
  if (!open || !dialog) return;
  const dollars = new Intl.NumberFormat('en-US', {style:'currency',currency:'USD'});
  const terms = {REGULAR_UNLEADED:'regular gas', MIDGRADE:'midgrade gas', PREMIUM:'premium gas', DIESEL:'diesel'};
  const messages = {
    FUEL_NOT_CONFIGURED:'In-ADS fuel prices are not connected yet. Open the nearby results below; no search form required.',
    ROUTING_LOCKED:'The saved ADS routing session is disconnected. Nearby results below still work.',
    FUEL_RATE_LIMIT:'One fuel lookup per minute. Wait a minute before refreshing, or open nearby results below.',
    FUEL_DAILY_LIMIT:'Today’s six fuel lookups have been used. Nearby Maps and Search remain available.',
    FUEL_PROVIDER_REJECTED:'The fuel-price provider rejected the lookup. Use the nearby results below; no search form required.',
    FUEL_PROVIDER_UNAVAILABLE:'The fuel-price provider is unavailable. Use nearby results below.'
  };
  let data, lookup;
  function links() {
    $('gasSearchPrices').href = 'https://www.google.com/search?q=' + encodeURIComponent((terms[grade.value] || 'regular gas') + ' prices near me');
  }
  function showUsage(usage) {
    $('gasBudget').textContent = usage && Number.isFinite(usage.remaining)
      ? 'Fuel lookups left today: ' + usage.remaining + ' / ' + usage.limit + ' · Separate from ADS routing requests.'
      : 'Fuel lookup does not use ADS routing requests.';
  }
  function price(station) {
    const value = station.prices?.[grade.value];
    return Number.isFinite(value?.amount) && value.amount > 0 ? value : null;
  }
  function navigationUrl(value) {
    if (typeof value !== 'string') return null;
    try {
      const url = new URL(value);
      if (url.origin !== 'https://www.google.com' || url.pathname !== '/maps/dir/' ||
          url.searchParams.get('api') !== '1' || !url.searchParams.get('destination')?.trim()) return null;
      url.searchParams.delete('origin');
      url.searchParams.delete('origin_place_id');
      url.searchParams.set('travelmode', 'driving');
      url.searchParams.set('dir_action', 'navigate');
      return url.href;
    } catch { return null; }
  }
  function lookupTime(timestamp) {
    return Number.isFinite(timestamp) ? new Date(timestamp).toLocaleString('en-US',
      {timeZone:'America/New_York',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}) + ' ET' : 'time unavailable';
  }
  function showResults() {
    if (!data) return;
    const stations = [...data.stations].sort((a,b) => (price(a)?.amount ?? Infinity) - (price(b)?.amount ?? Infinity) || a.miles-b.miles);
    const priced = stations.filter(price);
    $('gasRange').textContent = priced.length
      ? 'Lowest reported among ' + stations.length + ' returned stations: ' + dollars.format(price(priced[0]).amount) + '/gal at ' + priced[0].name + '. Prices available for ' + priced.length + '.'
      : 'No reported prices for this fuel grade. Station locations are shown below when available.';
    list.replaceChildren();
    for (const station of stations) {
      const row = document.createElement('li'), title = document.createElement('strong'), amount = document.createElement('span');
      title.textContent = station.name + ' · ' + station.miles.toFixed(1) + ' mi (straight-line)';
      amount.className = 'gas-price' + (price(station) ? ' gas-price-reported' : ' gas-price-unavailable');
      amount.textContent = price(station) ? dollars.format(price(station).amount) + '/gal' : 'Price unavailable';
      const detail = document.createElement('span'); detail.className = 'gas-details small muted';
      const report = price(station)?.updatedAt;
      const reportTime = report && Number.isFinite(Date.parse(report)) ? new Date(report).toLocaleString('en-US',{timeZone:'America/New_York',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}) + ' ET' : 'report time unavailable';
      detail.textContent = [station.address, price(station) ? 'Reported: ' + reportTime : ''].filter(Boolean).join(' · ');
      const href = navigationUrl(station.directions);
      const entry = document.createElement(href ? 'a' : 'div');
      entry.className = 'gas-station-link';
      const go = document.createElement('span'); go.className = 'gas-go';
      if (href) {
        entry.href = href; entry.target = '_blank'; entry.rel = 'noopener noreferrer';
        entry.setAttribute('aria-label', [station.name, amount.textContent, detail.textContent, 'Open driving directions'].filter(Boolean).join('. '));
        go.textContent = 'Directions →';
      } else {
        entry.className += ' gas-station-unavailable';
        go.textContent = 'Directions unavailable';
      }
      entry.append(title, amount, detail, go);
      row.append(entry);
      list.append(row);
    }
    $('gasSource').textContent = ['Google Maps', ...(Array.isArray(data.attributions) ? data.attributions : [])].join(' · ') + ' · Last lookup: ' + lookupTime(data.checkedAt) + '. Prices can change at the pump.';
    results.hidden = false;
  }
  function getLocation() {
    return new Promise((resolve,reject) => {
      if (!navigator.geolocation) return reject(new Error('Location is unavailable. Open nearby results below.'));
      navigator.geolocation.getCurrentPosition(({coords}) => resolve({latitude:coords.latitude,longitude:coords.longitude}),
        () => reject(new Error('Location was not available. Open nearby results below or allow location and refresh.')),
        {enableHighAccuracy:false,maximumAge:30000,timeout:10000});
    });
  }
  async function find() {
    if (lookup) return;
    const request = new AbortController(); lookup=request;
    refresh.disabled=true;
    // A refresh is not a new view: don't erase displayed results unless a new
    // successful response replaces them. Keep only this open dialog's results.
    if (!data) { results.hidden=true; list.replaceChildren(); showUsage(null); }
    status.textContent=data ? 'Checking for newer prices… Current results remain visible.' : 'Checking fuel service…';
    const ensureOpen = () => !request.signal.aborted;
    try {
      const ready = await fetch('/api/fuel/status',{signal:request.signal,cache:'no-store'});
      if (!ensureOpen()) return;
      if (!ready.ok) throw new Error('Fuel service unavailable. Open nearby results below.');
      const availability=await ready.json();
      if (!ensureOpen()) return;
      showUsage(availability.usage);
      if (!availability.configured) throw new Error(messages.FUEL_NOT_CONFIGURED);
      if (!availability.unlocked) throw new Error(messages.ROUTING_LOCKED);
      if (!availability.usage) throw new Error(messages.FUEL_NOT_CONFIGURED);
      if (availability.usage.remaining === 0) throw new Error(messages.FUEL_DAILY_LIMIT);
      if (availability.usage.minuteRemaining === 0) throw new Error(messages.FUEL_RATE_LIMIT);
      status.textContent='Finding your location…';
      const location=await getLocation();
      if (!ensureOpen()) return;
      status.textContent='Finding nearby stations and reported prices…';
      const response=await fetch('/api/fuel',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(location),signal:request.signal});
      const payload=await response.json();
      if (!ensureOpen()) return;
      showUsage(payload.usage || (Number.isFinite(payload.remaining) ? payload : null));
      if (!response.ok) throw new Error(messages[payload.error] || 'Fuel prices are unavailable. Open nearby results below.');
      if (!Array.isArray(payload.stations)) throw new Error('Fuel prices are unavailable. Open nearby results below.');
      data={...payload,checkedAt:Number.isFinite(payload.checkedAt) ? payload.checkedAt : Date.now()};
      status.textContent=payload.stations.length ? 'Stations within 10 miles · Ranked by reported price · Tap a station to open directions when parked' : 'No nearby stations returned. Try the nearby results below.';
      showResults();
    } catch (error) {
      if (ensureOpen()) {
        const message=error instanceof TypeError ? 'The fuel service could not be reached. Open nearby results below.' : error.message;
        status.textContent=data ? 'Prices not refreshed. Showing last results from ' + lookupTime(data.checkedAt) + '. ' + message : message;
        if (data) results.hidden=false;
      }
    } finally {
      if (lookup === request) {lookup=undefined;refresh.disabled=false;}
    }
  }
  links();
  open.addEventListener('click', () => {
    if (dialog.open) return;
    dialog.showModal();
    void find();
  });
  refresh.addEventListener('click',find);
  grade.addEventListener('change',() => {links();showResults();});
  dialog.addEventListener('close',() => {
    lookup?.abort();lookup=undefined;data=undefined;refresh.disabled=false;results.hidden=true;list.replaceChildren();
  });
})();
