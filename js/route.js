// Place search, route finding and the arithmetic of following a route.
// No screen code here.
window.RD = window.RD || {};

RD.route = (() => {
  // Free community services with fair-use limits: ask only when needed.
  const SEARCH = 'https://photon.komoot.io/api/';
  const ROUTER = 'https://valhalla1.openstreetmap.de/route';

  async function getJson(url) {
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), 25000);
    let response;
    try {
      response = await fetch(url, { signal: abort.signal, credentials: 'omit' });
    } catch (e) {
      throw new Error('No connection. Check your signal and try again.');
    } finally {
      clearTimeout(timer);
    }
    let body = null;
    try { body = await response.json(); } catch (e) { /* not JSON */ }
    if (!response.ok) {
      if (response.status === 429) throw new Error('The free service is busy. Wait a minute and try again.');
      if (body && body.error) throw new Error('No route: ' + body.error);
      throw new Error('The service didn’t answer properly. Try again shortly.');
    }
    return body;
  }

  // near: rounded to about 1 km, only to rank closer places first.
  async function search(text, near) {
    const query = new URLSearchParams({ q: text, limit: '6', lang: 'en' });
    if (near) {
      query.set('lat', near.lat.toFixed(2));
      query.set('lon', near.lon.toFixed(2));
    }
    const body = await getJson(`${SEARCH}?${query}`);
    return (body.features || []).map((f) => {
      const p = f.properties || {};
      const street = [p.housenumber, p.street].filter(Boolean).join(' ');
      const name = p.name || street || p.city || 'Unnamed place';
      return {
        name,
        detail: [p.name ? street : '', p.city, p.state, p.country].filter((x) => x && x !== name).join(', '),
        lon: f.geometry.coordinates[0],
        lat: f.geometry.coordinates[1]
      };
    });
  }

  // The route's shape arrives packed into text (six decimal places).
  function decode(text) {
    const points = [];
    let i = 0;
    let lat = 0;
    let lon = 0;
    const next = () => {
      let result = 0;
      let shift = 0;
      let byte;
      do {
        byte = text.charCodeAt(i++) - 63;
        result |= (byte & 0x1f) << shift;
        shift += 5;
      } while (byte >= 0x20 && i < text.length);
      return result & 1 ? ~(result >> 1) : result >> 1;
    };
    while (i < text.length) {
      lat += next();
      lon += next();
      points.push([lon / 1e6, lat / 1e6]);
    }
    return points;
  }

  const at = (c) => ({ lon: c[0], lat: c[1] });

  // Turns the router's reply into what the screen needs. With stops there is one
  // leg per place; they're joined into a single line, remembering where each ends.
  function build(trip) {
    const legs = (trip && trip.legs) || [];
    if (!legs.length) throw new Error('No route was found.');
    const coords = [];
    const steps = [];
    const ends = [];    // where on the line each leg finishes
    const departs = []; // each leg's opening instruction, said when leaving a stop
    legs.forEach((leg, n) => {
      const shape = decode(leg.shape);
      if (shape.length < 2) throw new Error('No route was found.');
      const offset = n ? coords.length - 1 : 0;
      for (let i = n ? 1 : 0; i < shape.length; i++) coords.push(shape[i]);
      ends.push(coords.length - 1);
      leg.maneuvers.forEach((m, i) => {
        const step = Object.assign({}, m, { begin_shape_index: m.begin_shape_index + offset });
        if (n && i === 0) { departs[n] = step; return; }
        if (n < legs.length - 1 && i === leg.maneuvers.length - 1) step.stop = n + 1;
        steps.push(step);
      });
    });
    const along = [0];
    for (let i = 1; i < coords.length; i++) along.push(along[i - 1] + RD.geo.distance(at(coords[i - 1]), at(coords[i])));
    return {
      coords, along, ends, departs, steps,
      metres: along[along.length - 1],
      seconds: trip.summary.time,
      highway: Boolean(trip.summary.has_highway)
    };
  }

  // places: any stops in order, then the destination.
  async function find(from, places, heading, options) {
    const start = { lat: from.lat, lon: from.lon };
    // Telling the router which way you're facing avoids instant U-turns.
    if (heading != null) { start.heading = Math.round(heading); start.heading_tolerance = 60; }
    const request = {
      locations: [start, ...places.map((p) => ({ lat: p.lat, lon: p.lon }))],
      costing: 'motorcycle', units: 'miles', language: 'en-US'
    };
    // A strong preference, not a ban: highway is still used if there's no sensible way round.
    if (options && options.avoidHighways) request.costing_options = { motorcycle: { use_highways: 0 } };
    const body = await getJson(`${ROUTER}?json=${encodeURIComponent(JSON.stringify(request))}`);
    return build(body.trip);
  }

  // Where on the route is this position? Looks near the last spot first, so a
  // road that doubles back doesn't make the guidance jump ahead. It stays within
  // the current leg (floor to ceiling), so it can't skip past a stop.
  function locate(route, here, lastIndex, floor, ceiling) {
    const metresPerDegree = 111320;
    const shrink = Math.cos(here.lat * Math.PI / 180);
    const scan = (from, to) => {
      let best = null;
      for (let i = from; i < to; i++) {
        const ax = (route.coords[i][0] - here.lon) * shrink * metresPerDegree;
        const ay = (route.coords[i][1] - here.lat) * metresPerDegree;
        const dx = (route.coords[i + 1][0] - here.lon) * shrink * metresPerDegree - ax;
        const dy = (route.coords[i + 1][1] - here.lat) * metresPerDegree - ay;
        const length = dx * dx + dy * dy;
        const f = length ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / length)) : 0;
        const off = Math.hypot(ax + dx * f, ay + dy * f);
        if (!best || off < best.off) {
          best = { index: i, off, along: route.along[i] + (route.along[i + 1] - route.along[i]) * f };
        }
      }
      return best;
    };
    const last = route.coords.length - 1;
    const low = Math.min(floor || 0, last - 1);
    const high = Math.max(low + 1, ceiling == null ? last : ceiling);
    const close = scan(Math.max(low, lastIndex - 5), Math.min(high, lastIndex + 150));
    if (close && close.off <= 60) return close;
    return scan(low, high);
  }

  // The next turn that's still ahead.
  function upcoming(route, spot) {
    for (let k = 1; k < route.steps.length; k++) {
      const where = route.along[route.steps[k].begin_shape_index];
      if (where > spot.along + 8) return { k, step: route.steps[k], metres: where - spot.along };
    }
    const k = route.steps.length - 1;
    return { k, step: route.steps[k], metres: Math.max(0, route.metres - spot.along) };
  }

  return { search, find, build, decode, locate, upcoming };
})();
