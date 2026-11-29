/**
 * WHERE THE PHONE IS, ONLY WHILE HOUR IS OPEN (ADR-296). One question for
 * everything (the departure and «Comer»), asked once and explained; the
 * answer is kept on this device (`hour.location`), the positions never are:
 * each one lives in memory for the comparison and «Cerca de aquí», and goes.
 * Nothing in the background: no `watchPosition`, no service worker; a fix is
 * asked when a screen that needs it is open and visible.
 */

import { browser } from '$app/environment';
import { CONSENT_KEY, consentFrom, mayAsk, type Consent, type Fix } from './departure';

/** A fix this recent is reused instead of asking the phone again. */
const FRESH_MS = 60_000;

function readConsent(): Consent {
  if (!browser) return 'unknown';
  try {
    return consentFrom(localStorage.getItem(CONSENT_KEY));
  } catch {
    return 'unknown';
  }
}

class Here {
  consent = $state<Consent>(readConsent());
  /** The browser said no (or the person blocked it in its settings). */
  denied = $state(false);
  /** The last fix and when, in memory only. */
  fix = $state<(Fix & { at: number }) | null>(null);
  busy = $state(false);
  /** Trips (`id.day`) this phone was seen at the start of, this session: no position, only that it was there. */
  readonly sawNear = new Set<string>();

  get api(): boolean {
    return browser && typeof navigator !== 'undefined' && 'geolocation' in navigator;
  }

  /** Hour may still ask its one question. */
  get askable(): boolean {
    return mayAsk(this.consent, { api: this.api, denied: this.denied });
  }

  /** The person may be located now: said yes and the browser did not refuse. */
  get on(): boolean {
    return this.consent === 'yes' && this.api && !this.denied;
  }

  answer(v: 'yes' | 'no') {
    this.consent = v;
    try {
      localStorage.setItem(CONSENT_KEY, v);
    } catch {
      /* private window: the answer lasts this visit */
    }
  }

  /** One fix, now (a recent one is reused unless `fresh`). Null when it cannot be had. */
  async locate(fresh = false): Promise<(Fix & { at: number }) | null> {
    if (!this.api || this.consent !== 'yes') return null;
    if (!fresh && this.fix && Date.now() - this.fix.at < FRESH_MS) return this.fix;
    this.busy = true;
    try {
      const pos = await new Promise<GeolocationPosition>((resolve, reject) =>
        navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: false, timeout: 15_000, maximumAge: fresh ? 0 : FRESH_MS }),
      );
      this.fix = { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy, at: Date.now() };
      this.denied = false;
      return this.fix;
    } catch (err) {
      // PERMISSION_DENIED: the browser's own no closes the question for good.
      if ((err as GeolocationPositionError)?.code === 1) {
        this.denied = true;
        this.answer('no');
      }
      return null;
    } finally {
      this.busy = false;
    }
  }

  /** «Sí»: the explicit yes, then the browser's own question. */
  async allow(): Promise<(Fix & { at: number }) | null> {
    this.answer('yes');
    return this.locate();
  }
}

export const here = new Here();
