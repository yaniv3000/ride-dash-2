// Navigate page: destination search, route preview, a rider's-eye view that
// turns with you, spoken directions and automatic rerouting.
(() => {
  const $ = (id) => document.getElementById(id);
  const MPH = 2.2369362921;
  const MOVING_MPH = 5; // above this the search is locked
  const STYLES = {
    day: 'https://tiles.openfreemap.org/styles/liberty',
    night: 'https://tiles.openfreemap.org/styles/dark'
  };

  let map = null;
  let me = null;        // rider marker
  let pin = null;       // destination marker
  let here = null;      // latest GPS reading
  let facing = null;    // last good heading
  let dest = null;
  let route = null;
  let phase = 'search'; // search | preview | riding | arrived
  let follow = true;
  let lastIndex = 0;
  let offCount = 0;
  let routedAt = 0;
  let routing = false;
  let ticket = 0;
  const spoken = new Set();
  let muted = RD.prefs.get('nav-muted', 'no') === 'yes';
  let voiceReady = false;
  let noteTimer = null;

  // ---------- Small helpers ----------

  function note(message, ms = 5000) {
    $('note').textContent = message;
    $('note').hidden = !message;
    clearTimeout(noteTimer);
    if (message && ms) noteTimer = setTimeout(() => { $('note').hidden = true; }, ms);
  }

  const miles = (m) => {
    const v = m / 1609.344;
    return v < 10 ? v.toFixed(1) : String(Math.round(v));
  };
  const shortDistance = (m) => (m < 290 ? `${Math.max(50, Math.round(m * 3.28084 / 50) * 50)} ft` : `${miles(m)} mi`);
  const duration = (seconds) => {
    const m = Math.max(1, Math.round(seconds / 60));
    return m < 60 ? `${m} min` : `${Math.floor(m / 60)} hr ${m % 60} min`;
  };

  // ---------- Voice ----------

  function speak(text) {
    if (muted || !('speechSynthesis' in window) || !text) return;
    window.speechSynthesis.cancel();
    const words = new SpeechSynthesisUtterance(text);
    words.lang = 'en-US';
    window.speechSynthesis.speak(words);
  }

  // iPhones only allow speech after a tap, so the first tap switches it on.
  function unlockVoice() {
    if (voiceReady || !('speechSynthesis' in window)) return;
    voiceReady = true;
    const quiet = new SpeechSynthesisUtterance(' ');
    quiet.volume = 0;
    window.speechSynthesis.speak(quiet);
  }

  function drawVoice() {
    $('voiceBtn').textContent = muted ? 'Voice off' : 'Voice on';
    $('voiceBtn').setAttribute('aria-pressed', String(!muted));
  }

  // ---------- Map ----------

  function routeData() {
    return { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: route ? route.coords : [] } };
  }

  function drawRoute() {
    if (!map || !map.isStyleLoaded()) return;
    const source = map.getSource('route');
    if (source) { source.setData(routeData()); return; }
    map.addSource('route', { type: 'geojson', data: routeData() });
    const layout = { 'line-cap': 'round', 'line-join': 'round' };
    map.addLayer({ id: 'route-edge', type: 'line', source: 'route', layout, paint: { 'line-color': '#06203f', 'line-width': 13 } });
    map.addLayer({ id: 'route-line', type: 'line', source: 'route', layout, paint: { 'line-color': '#2f8cff', 'line-width': 8 } });
  }

  function marker(className, html) {
    const el = document.createElement('div');
    el.className = className;
    el.innerHTML = html; // fixed drawings only
    return el;
  }

  function setupMap() {
    if (!window.maplibregl) {
      note('The map didn’t load. Check your signal, then reload.', 0);
      return;
    }
    let shown = RideTheme.mode();
    try {
      map = new maplibregl.Map({
        container: 'navmap', style: STYLES[shown], center: [-97, 39], zoom: 3,
        maxPitch: 70, attributionControl: false
      });
    } catch (e) {
      map = null;
      note('This browser can’t draw the 3D map.', 0);
      return;
    }
    map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-right');
    map.on('style.load', drawRoute);
    map.on('load', drawRoute);
    // Moving the map by hand pauses following.
    for (const type of ['dragstart', 'rotatestart', 'pitchstart', 'zoomstart']) {
      map.on(type, (e) => { if (e.originalEvent) setFollow(false); });
    }
    document.addEventListener('themechange', () => {
      const next = RideTheme.mode();
      if (next === shown) return;
      shown = next;
      map.setStyle(STYLES[next], { diff: false });
    });
    me = new maplibregl.Marker({
      element: marker('rider-mark', '<svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="21"/><path d="M24 8 L36 36 L24 29 L12 36 Z"/></svg>'),
      rotationAlignment: 'map', pitchAlignment: 'map'
    });
    new ResizeObserver(() => map.resize()).observe($('navmap'));
  }

  function setFollow(on) {
    follow = on;
    $('centerBtn').hidden = on || !here;
    if (on) moveCamera(true);
  }

  function moveCamera(jump) {
    if (!map || !here || !follow || phase === 'preview') return;
    const riding = phase === 'riding';
    const speed = here.speed || 0;
    const height = $('navmap').clientHeight;
    map.easeTo({
      center: [here.lon, here.lat],
      bearing: riding && facing != null ? facing : 0,
      pitch: riding ? 60 : 0,
      zoom: riding ? (speed > 22 ? 15.5 : speed > 11 ? 16.3 : 17.2) : Math.max(map.getZoom(), 14.5),
      // Keeps the rider low on the screen, with more road ahead.
      padding: { top: riding ? Math.max(0, Math.round(2 * Math.min(height * 0.71, height - 130) - height)) : 0, bottom: 0, left: 0, right: 0 },
      duration: jump ? 600 : 950,
      easing: (t) => t
    });
  }

  function overview() {
    if (!map || !route) return;
    setFollow(false);
    const bounds = route.coords.reduce((b, c) => b.extend(c), new maplibregl.LngLatBounds(route.coords[0], route.coords[0]));
    const wide = $('navmap').clientWidth > $('navmap').clientHeight;
    map.fitBounds(bounds, {
      padding: wide ? { top: 40, bottom: 90, left: 150, right: 60 } : { top: 100, bottom: 230, left: 130, right: 30 },
      pitch: 0, bearing: 0, duration: 700, maxZoom: 16
    });
  }

  // ---------- Screens ----------

  function show(next) {
    phase = next;
    document.body.dataset.phase = next;
    $('search').hidden = next !== 'search';
    $('preview').hidden = next !== 'preview';
    $('turn').hidden = next !== 'riding' && next !== 'arrived';
    $('tripbar').hidden = next !== 'riding' && next !== 'arrived';
    $('overviewBtn').hidden = !route || next === 'search';
  }

  function clearRoute() {
    ticket += 1;
    route = null;
    dest = null;
    if (pin) pin.remove();
    drawRoute();
    RD.prefs.set('nav-dest', '');
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    show('search');
    setFollow(true);
  }

  // ---------- Searching ----------

  const movingFast = () => Boolean(here && (here.speed || 0) * MPH > MOVING_MPH);

  function drawLock() {
    const locked = movingFast();
    $('query').disabled = locked;
    $('searchBtn').disabled = locked;
    $('results').classList.toggle('locked', locked);
    $('lockNote').hidden = !locked;
    if (locked) $('query').blur();
  }

  async function runSearch(event) {
    event.preventDefault();
    const text = $('query').value.trim();
    if (!text || movingFast()) return;
    $('query').blur();
    $('results').replaceChildren();
    note('Searching…', 0);
    try {
      const places = await RD.route.search(text, here);
      note(places.length ? '' : 'Nothing found. Try adding a town or state.');
      $('results').replaceChildren(...places.map((place) => {
        const button = document.createElement('button');
        button.type = 'button';
        const title = document.createElement('strong');
        title.textContent = place.name;
        const detail = document.createElement('span');
        detail.textContent = [place.detail, here ? `${miles(RD.geo.distance(here, place))} mi away` : ''].filter(Boolean).join(' · ');
        button.append(title, detail);
        button.addEventListener('click', () => { if (!movingFast()) choose(place); });
        const item = document.createElement('li');
        item.append(button);
        return item;
      }));
    } catch (err) {
      note(err.message, 8000);
    }
  }

  // ---------- Routing ----------

  function adopt(found) {
    route = found;
    lastIndex = 0;
    offCount = 0;
    spoken.clear();
    routedAt = Date.now();
    drawRoute();
  }

  function placePin() {
    if (!map) return;
    if (!pin) pin = new maplibregl.Marker({ element: marker('dest-mark', '<svg viewBox="0 0 32 42"><path d="M16 1a15 15 0 0 1 15 15c0 11-15 25-15 25S1 27 1 16A15 15 0 0 1 16 1Z"/><circle cx="16" cy="16" r="6"/></svg>'), anchor: 'bottom' });
    pin.setLngLat([dest.lon, dest.lat]).addTo(map);
  }

  async function choose(place) {
    if (!here) { note('Waiting for your location. Try again in a moment.'); return; }
    const mine = ++ticket;
    dest = place;
    note('Finding a route…', 0);
    try {
      const found = await RD.route.find(here, place, null);
      if (mine !== ticket) return;
      adopt(found);
      note('');
      placePin();
      $('previewName').textContent = place.name;
      $('previewInfo').textContent = `${miles(found.metres)} mi · ${duration(found.seconds)} · arrive ${RD.fmt.clock(Date.now() + found.seconds * 1000)}`;
      $('previewNote').textContent = 'Times don’t include traffic or road closures.';
      show('preview');
      overview();
    } catch (err) {
      if (mine === ticket) note(err.message, 9000);
    }
  }

  function go() {
    if (!route) return;
    unlockVoice();
    RD.prefs.set('nav-dest', JSON.stringify(dest));
    if (facing == null || (here && here.held)) {
      // Not moving yet: look the way the route sets off.
      facing = route.steps[0].bearing_after != null ? route.steps[0].bearing_after : facing;
    }
    show('riding');
    setFollow(true);
    speak(route.steps[0].verbal_pre_transition_instruction || route.steps[0].instruction);
    if (here) guide();
  }

  async function reroute() {
    if (routing || !dest || !here) return;
    routing = true;
    routedAt = Date.now();
    const mine = ticket;
    note('Finding a new route…', 0);
    speak('Rerouting.');
    try {
      const found = await RD.route.find(here, dest, here.held ? null : here.heading);
      if (mine !== ticket) return;
      adopt(found);
      note('New route.', 2500);
      guide();
    } catch (err) {
      note(`Couldn’t reroute. ${err.message}`, 6000);
    } finally {
      routing = false;
    }
  }

  // ---------- Guidance ----------

  // Which way the arrow points for each kind of turn, in degrees.
  function turnShape(type) {
    const angles = { 9: 45, 10: 90, 11: 135, 12: 180, 13: -180, 14: -135, 15: -90, 16: -45, 18: 45, 19: -45, 20: 45, 21: -45, 23: 30, 24: -30, 37: 30, 38: -30 };
    if (type >= 4 && type <= 6) return { kind: 'flag' };
    if (type === 26 || type === 27) return { kind: 'circle' };
    return { kind: 'arrow', angle: angles[type] || 0 };
  }

  function drawTurnIcon(type) {
    const shape = turnShape(type);
    let drawing;
    if (shape.kind === 'flag') drawing = '<path d="M15 44V6h22l-5 8 5 8H19"/>';
    else if (shape.kind === 'circle') drawing = '<path d="M24 44V34M24 34a11 11 0 1 1 11-11M29 18l6 6 6-6"/>';
    else if (Math.abs(shape.angle) === 180) {
      const flip = shape.angle < 0 ? ' transform="translate(48 0) scale(-1 1)"' : '';
      drawing = `<g${flip}><path d="M14 44V18a10 10 0 0 1 20 0v12M26 23l8 9 8-9"/></g>`;
    } else {
      const a = shape.angle * Math.PI / 180;
      const x = 24 + 17 * Math.sin(a);
      const y = 26 - 17 * Math.cos(a);
      const head = (spread) => {
        const b = a + Math.PI + spread;
        return `${(x + 11 * Math.sin(b)).toFixed(1)} ${(y - 11 * Math.cos(b)).toFixed(1)}`;
      };
      drawing = `<path d="M24 45V26L${x.toFixed(1)} ${y.toFixed(1)}M${head(0.7)}L${x.toFixed(1)} ${y.toFixed(1)}L${head(-0.7)}"/>`;
    }
    $('turnIcon').innerHTML = drawing;
  }

  function guide() {
    if (phase !== 'riding' || !route || !here) return;
    const spot = RD.route.locate(route, here, lastIndex);
    const accurate = here.acc <= 50;

    // Off the route for three readings in a row while moving: find a new one.
    if (accurate && spot.off > Math.max(55, here.acc * 1.5)) {
      if ((here.speed || 0) > 1) offCount += 1;
      if (offCount >= 3 && Date.now() - routedAt > 15000) reroute();
    } else {
      offCount = 0;
      lastIndex = spot.index;
    }

    const end = route.coords[route.coords.length - 1];
    const left = Math.max(0, route.metres - spot.along);
    if (accurate && spot.off < 60 && (left < 35 || RD.geo.distance(here, { lon: end[0], lat: end[1] }) < 30)) {
      show('arrived');
      drawTurnIcon(4);
      $('turnDistance').textContent = 'Arrived';
      $('turnText').textContent = dest.name;
      $('tripArrive').textContent = 'You’re here';
      $('tripRest').textContent = '';
      speak(`You have arrived at ${dest.name}.`);
      RD.prefs.set('nav-dest', '');
      return;
    }

    const next = RD.route.upcoming(route, spot);
    drawTurnIcon(next.step.type);
    $('turnDistance').textContent = shortDistance(next.metres);
    $('turnText').textContent = next.step.instruction;

    const seconds = route.metres ? route.seconds * left / route.metres : 0;
    $('tripArrive').textContent = `Arrive ${RD.fmt.clock(Date.now() + seconds * 1000)}`;
    $('tripRest').textContent = `${duration(seconds)} · ${miles(left)} mi`;

    // A heads-up half a mile out on longer stretches, then the turn itself.
    const speed = here.speed || 0;
    const nowAt = Math.max(70, speed * 9);
    const stretch = route.along[next.step.begin_shape_index] - route.along[route.steps[next.k - 1] ? route.steps[next.k - 1].begin_shape_index : 0];
    if (next.step.type >= 4 && next.step.type <= 6 && next.metres <= nowAt) return; // arrival is announced once, above
    if (next.metres <= nowAt) {
      if (!spoken.has(next.k + ':now')) {
        spoken.add(next.k + ':now');
        spoken.add(next.k + ':early');
        speak(next.step.verbal_pre_transition_instruction || next.step.instruction);
      }
    } else if (next.metres <= 805 && stretch > 1100 && !spoken.has(next.k + ':early')) {
      spoken.add(next.k + ':early');
      const far = next.metres > 560 ? 'half a mile' : next.metres > 320 ? 'a quarter mile' : '800 feet';
      speak(`In ${far}, ${next.step.verbal_transition_alert_instruction || next.step.instruction}`);
    }
  }

  // ---------- GPS and recording ----------

  // The speedometer's Distance reading: this recording's miles, counted from the
  // last press-and-hold reset there. 0.0 when nothing is being recorded.
  function drawDistance() {
    const ride = recorder.ride;
    let since = 0;
    try {
      const reset = JSON.parse(RD.prefs.get('trip', 'null'));
      if (reset && ride && reset.id === ride.id) since = reset.distance;
    } catch (e) { /* ignore a damaged value */ }
    const units = RD.units.get();
    $('dist').textContent = RD.fmt.distance(Math.max(0, (ride ? ride.distance : 0) - since), units);
  }

  function drawRecording() {
    drawDistance();
    const on = Boolean(recorder.ride);
    $('recordBtn').textContent = on ? '● Recording' : 'Record ride';
    $('recordBtn').disabled = on;
    $('recordBtn').title = on ? 'End the ride from the speedometer' : 'Start recording this ride';
  }

  const recorder = RD.createRecorder({
    fix(fix) {
      const first = !here;
      here = fix;
      if (fix.heading != null && !fix.held) facing = fix.heading;
      RideTheme.updatePlace(fix.lat, fix.lon);
      $('speed').textContent = fix.speed == null ? '--' : String(Math.round(fix.speed * MPH));
      if (me && map) {
        me.setLngLat([fix.lon, fix.lat]).setRotation(facing || 0);
        me.addTo(map);
      }
      if (first && map && phase !== 'preview') map.jumpTo({ center: [fix.lon, fix.lat], zoom: 14.5 });
      drawLock();
      guide();
      moveCamera(false);
    },
    ride() { drawDistance(); },
    gpsError(error) {
      if (error.code === 1) note('Location is blocked. Allow it in your phone’s settings, then reload.', 0);
      else if (!here) note('Still looking for GPS. This is quicker outdoors.', 5000);
      drawRecording();
    },
    storageError() { note('Couldn’t save a GPS point. Free up storage on this device.'); },
    endedElsewhere() { recorder.liveOnly(); drawRecording(); }
  });

  async function startRecording() {
    try {
      await recorder.startRide();
      note('Recording. End the ride from the speedometer.');
    } catch (e) {
      recorder.liveOnly();
      note('This browser won’t save the ride.');
    }
    drawRecording();
  }

  // Starts GPS, carrying on any ride that's being recorded.
  async function startGps() {
    if (!('geolocation' in navigator) || !window.isSecureContext) {
      note('Location only works over https.', 0);
      return;
    }
    let open = null;
    try {
      open = (await RD.store.listRides()).find((r) => r.status === 'recording' && Date.now() - (r.lastT || r.createdAt) < RD.RESUME_WINDOW_MS);
    } catch (e) { /* storage unavailable */ }
    if (open) recorder.resume(open);
    else recorder.liveOnly();
    drawRecording();
  }

  // ---------- Start ----------

  function wire() {
    $('searchForm').addEventListener('submit', runSearch);
    $('goBtn').addEventListener('click', go);
    $('cancelBtn').addEventListener('click', clearRoute);
    $('endBtn').addEventListener('click', clearRoute);
    $('overviewBtn').addEventListener('click', overview);
    $('centerBtn').addEventListener('click', () => setFollow(true));
    $('recordBtn').addEventListener('click', startRecording);
    $('voiceBtn').addEventListener('click', () => {
      unlockVoice();
      muted = !muted;
      RD.prefs.set('nav-muted', muted ? 'yes' : 'no');
      if (muted && 'speechSynthesis' in window) window.speechSynthesis.cancel();
      else speak('Voice directions on.');
      drawVoice();
    });
    document.addEventListener('pointerdown', unlockVoice, { once: true });
    // The reading may have been reset on the speedometer since this page was shown.
    window.addEventListener('pageshow', drawDistance);
    // Swiping down on the buttons goes back to the speedometer. Swiping on the
    // map still moves the map, and typing in the search box is left alone.
    RD.swipe.listen({ way: 'down', url: './', allowed: (el) => Boolean(el.closest('.rail')) });
  }

  async function start() {
    wire();
    drawVoice();
    show('search');
    setupMap();
    await startGps();

    // Coming back from another page carries on to the same place.
    let saved = null;
    try { saved = JSON.parse(RD.prefs.get('nav-dest', '') || 'null'); } catch (e) { saved = null; }
    if (!saved || !Number.isFinite(saved.lat)) return;
    note(`Waiting for GPS to continue to ${saved.name}…`, 0);
    const wait = setInterval(async () => {
      if (!here || phase !== 'search') {
        if (phase !== 'search') clearInterval(wait);
        return;
      }
      clearInterval(wait);
      await choose(saved);
      if (route) go();
    }, 700);
  }


  start();
})();
