import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import type { RestaurantReview, ReviewsPayload } from '@smartdine/shared';
import { REPO_ROOT } from '../env.js';
import { loadDinerMenu, type DinerDeps } from './dinerShared.js';

/**
 * Restaurant reviews. With GOOGLE_PLACES_API_KEY and GOOGLE_PLACE_ID set, these are the
 * restaurant's real Google Maps reviews (Places API, at most 5, cached 30 minutes).
 * Without them the demo shows sample reviews from data/sample_reviews.json, labelled
 * as samples so nobody mistakes them for real ones.
 */
const CACHE_MS = 30 * 60_000;
let cache: { at: number; payload: Omit<ReviewsPayload, 'smartdine'> } | null = null;

function sampleReviews(restaurant: string): Omit<ReviewsPayload, 'smartdine'> {
  const raw = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'data', 'sample_reviews.json'), 'utf-8')) as {
    reviews: Array<Omit<RestaurantReview, 'author_photo'>>;
  };
  const reviews = raw.reviews.map((r) => ({ ...r, author_photo: null }));
  const avg = reviews.reduce((s, r) => s + r.rating, 0) / Math.max(1, reviews.length);
  return { source: 'sample', place: { name: restaurant, rating: Math.round(avg * 10) / 10, total: reviews.length, maps_url: null }, reviews };
}

interface GooglePlace {
  displayName?: { text?: string };
  rating?: number;
  userRatingCount?: number;
  googleMapsUri?: string;
  reviews?: Array<{
    name?: string;
    rating?: number;
    relativePublishTimeDescription?: string;
    text?: { text?: string; languageCode?: string };
    originalText?: { text?: string; languageCode?: string };
    authorAttribution?: { displayName?: string; uri?: string; photoUri?: string };
  }>;
}

async function googleReviews(deps: DinerDeps, menuNames: Array<{ id: string; name: string }>): Promise<Omit<ReviewsPayload, 'smartdine'>> {
  const res = await fetch(`https://places.googleapis.com/v1/places/${encodeURIComponent(deps.env.googlePlaceId)}`, {
    headers: {
      'X-Goog-Api-Key': deps.env.googlePlacesApiKey,
      'X-Goog-FieldMask': 'displayName,rating,userRatingCount,googleMapsUri,reviews',
    },
    signal: AbortSignal.timeout(6000),
  });
  if (!res.ok) throw new Error(`Places API HTTP ${res.status}`);
  const place = (await res.json()) as GooglePlace;
  const reviews: RestaurantReview[] = (place.reviews ?? []).map((r, i) => {
    const text = r.originalText?.text ?? r.text?.text ?? '';
    const lower = text.toLowerCase();
    return {
      id: r.name ?? `g${i}`,
      author: r.authorAttribution?.displayName ?? 'Google user',
      author_photo: r.authorAttribution?.photoUri ?? null,
      author_meta: 'Google Maps review',
      rating: r.rating ?? 0,
      text,
      relative_time: r.relativePublishTimeDescription ?? '',
      dishes: menuNames.filter((m) => lower.includes(m.name.toLowerCase())).map((m) => m.id),
      language: r.originalText?.languageCode ?? r.text?.languageCode ?? 'en',
    };
  });
  return {
    source: 'google',
    place: {
      name: place.displayName?.text ?? deps.restaurant,
      rating: place.rating ?? 0,
      total: place.userRatingCount ?? reviews.length,
      maps_url: place.googleMapsUri ?? null,
    },
    reviews,
  };
}

export function createReviewsRouter(deps: DinerDeps) {
  const router = Router();

  router.get('/', async (_req, res) => {
    let base = cache && Date.now() - cache.at < CACHE_MS ? cache.payload : null;
    if (!base) {
      if (deps.env.googlePlacesApiKey && deps.env.googlePlaceId) {
        try {
          const menu = await loadDinerMenu(deps);
          base = await googleReviews(deps, menu.map((m) => ({ id: m.id, name: m.name })));
        } catch (err) {
          console.warn('[SmartDine] Google reviews unavailable, showing samples:', err instanceof Error ? err.message : err);
        }
      }
      base ??= sampleReviews(deps.restaurant);
      cache = { at: Date.now(), payload: base };
    }

    let smartdine: ReviewsPayload['smartdine'] = { average: null, count: 0 };
    const repo = deps.getDinerRepo();
    if (repo) {
      try {
        smartdine = await repo.ratingSummary();
      } catch {
        // Feedback table not there yet: the reviews still show
      }
    }
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.json({ ...base, smartdine } satisfies ReviewsPayload);
  });

  return router;
}

/** For tests */
export function clearReviewsCache() {
  cache = null;
}
