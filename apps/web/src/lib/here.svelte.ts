/**
 * WHERE THE PHONE IS, ONLY WHILE ZERØ TOUR IS OPEN (ADR-297). One question for
 * everything (the departure and «Comer»), asked once and explained; the
 * answer is kept on this device (`zerotour.location`), the positions never are:
 * each one lives in memory for the comparison and «Cerca de aquí», and goes.
 * Nothing in the background: no `watchPosition`, no service worker; a fix is
 * asked when a screen that needs it is open and visible.
 *
 * The browser's own permission is followed too (ADR-314): already granted,
 * Zerø Tour does not ask and counts it as the yes; denied, it does not ask; only
 * «prompt», or a browser that cannot tell, leaves the question.
 */

import { browser } from '$app/environment';
import { CONSENT_KEY, consentFrom, consentWith, followPermission, mayAsk, type Consent, type Fix, type Permission } from './departure';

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

export class Here {
  /** The answer given in Zerø Tour, kept on this device. */
  consent = $state<Consent>(readConsent());
  /** What the browser says (Permissions API), live; null where it cannot tell. */
  perm = $state<Permission>(null);
  /** The browser has not answered yet: the question waits, so it does not flash for a granted phone. */
  checking = $state(false);
  /** The browser said no (or the person blocked it in its settings). */
  denied = $state(false);
  /** The last fix and when, in memory only. */
  fix = $state<(Fix & { at: number }) | null>(null);
  busy = $state(false);
  /** Trips (`id.day`) this phone was seen at the start of, this session: no position, only that it was there. */
  readonly sawNear = new Set<string>();

  constructor(perms?: Parameters<typeof followPermission>[0]) {
    const source = perms ?? (browser && typeof navigator !== 'undefined' ? navigator.permissions : undefined);
    if (!source) return;
    this.checking = true;
    void followPermission(source, (p) => this.setPerm(p)).finally(() => (this.checking = false));
  }

  setPerm(p: Permission) {
    this.perm = p;
    // The browser's word, when it has one, is the truth about a refusal.
    if (p) this.denied = p === 'denied';
  }

  /** The answer that counts: Zerø Tour's, or the browser's grant standing in for it. */
  get answered(): Consent {
    return consentWith(this.consent, this.perm);
  }

  get api(): boolean {
    return browser && typeof navigator !== 'undefined' && 'geolocation' in navigator;
  }

  /** Zerø Tour may still ask its one question. */
  get askable(): boolean {
    return !this.checking && mayAsk(this.answered, { api: this.api, denied: this.denied });
  }

  /** The person may be located now: said yes and the browser did not refuse. */
  get on(): boolean {
    return this.answered === 'yes' && this.api && !this.denied;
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
    if (!this.api || this.answered !== 'yes') return null;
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
      // PERMISSION_DENIED: the browser's own no closes the question. Where
      // the browser can say it (`perm`), it carries the no and lifting it in
      // its settings brings the yes back; without it, the no is kept here.
      if ((err as GeolocationPositionError)?.code === 1) {
        this.denied = true;
        if (this.perm === null) this.answer('no');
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
