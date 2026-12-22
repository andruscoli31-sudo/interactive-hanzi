// Funzione «youtube» in un solo file: si incolla nel pannello di Supabase, Edge Functions. Generato da scripts/funzioni.mjs, non modificare a mano.
// @ts-nocheck
// supabase/functions/_shared/feed-core.js
const DEFAULT_ORIGINS = [
	"https://andruscoli31-sudo.github.io",
	"https://localhost",
	"capacitor://localhost",
	"http://localhost",
	"http://localhost:8080"
];
/** Valore di ALLOWED_ORIGINS ("a, b/") → elenco senza doppioni, con le origini predefinite. */
function parseAllowedOrigins(raw) {
	const extra = String(raw ?? "").split(",").map((s) => s.trim().replace(/\/+$/, "")).filter(Boolean);
	return [.../* @__PURE__ */ new Set([...DEFAULT_ORIGINS, ...extra])];
}
function corsHeaders(req, allowed) {
	const origin = req.headers.get("origin");
	if (!origin || !allowed.includes(origin)) return {};
	return {
		"access-control-allow-origin": origin,
		"access-control-allow-headers": "authorization, apikey, content-type, x-client-info",
		"access-control-allow-methods": "GET, OPTIONS",
		vary: "Origin"
	};
}
const json = (body, status, headers) => new Response(JSON.stringify(body), {
	status,
	headers: {
		"content-type": "application/json; charset=utf-8",
		...headers
	}
});
const API = "https://www.googleapis.com/youtube/v3";
var YtError = class extends Error {
	constructor(code, message, status = 502) {
		super(message);
		this.code = code;
		this.status = status;
	}
};
/** Durata ISO 8601 (PT1H2M3S) → secondi; null se non valida (dirette: P0D). */
function parseDuration(iso) {
	const m = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(String(iso ?? ""));
	if (!m) return null;
	const total = Number(m[1] ?? 0) * 86400 + Number(m[2] ?? 0) * 3600 + Number(m[3] ?? 0) * 60 + Number(m[4] ?? 0);
	return total > 0 ? total : null;
}
const decode = (s) => String(s ?? "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, "\"").replace(/&#39;/g, "'");
/** Risposte search + videos → elenco normalizzato; esclude ciò che non si può incorporare. */
function normalizeResults(searchBody, videosBody) {
	const details = new Map((videosBody?.items ?? []).map((v) => [v.id, v]));
	const out = [];
	for (const it of searchBody?.items ?? []) {
		const id = it.id?.videoId;
		const d = details.get(id);
		if (!id || !/^[A-Za-z0-9_-]{11}$/.test(id) || !d) continue;
		if (d.status?.embeddable === false) continue;
		const dur = parseDuration(d.contentDetails?.duration);
		out.push({
			id,
			title: decode(it.snippet?.title),
			channel: decode(it.snippet?.channelTitle),
			published_at: it.snippet?.publishedAt ?? null,
			duration_sec: dur,
			live: dur == null,
			excerpt: decode(it.snippet?.description).slice(0, 200)
		});
	}
	return out;
}
function mapApiError(res, body) {
	const reason = body?.error?.errors?.[0]?.reason ?? "";
	if (res.status === 403 && /quota|rateLimit/i.test(reason)) return new YtError("quota", "Il limite giornaliero delle ricerche YouTube è esaurito: riprova domani.", 429);
	if (res.status === 400 && /keyInvalid/i.test(reason)) return new YtError("bad_key", "La chiave di YouTube configurata nella funzione non è valida.", 502);
	if (res.status === 403) return new YtError("forbidden", "YouTube ha rifiutato la richiesta (controlla la chiave e l’API abilitata).", 502);
	return new YtError("upstream", `YouTube ha risposto con un errore (${res.status}).`, 502);
}
/**
* GET ?q=<testo>[&limit=<1..12>][&duration=short|medium|long]
* @param deps { fetchFn, apiKey, allowedOrigins, now?, cache?:Map, cacheTtlMs?, requireKey?:string, rate?:{max,windowMs,hits:Map} }
*/
async function handleYouTubeRequest(req, deps) {
	const cors = corsHeaders(req, deps.allowedOrigins ?? []);
	if (req.method === "OPTIONS") return new Response(null, {
		status: 204,
		headers: cors
	});
	if (req.method !== "GET") return json({
		ok: false,
		error: "method",
		message: "Metodo non ammesso."
	}, 405, cors);
	try {
		if (deps.requireKey && req.headers.get("apikey") !== deps.requireKey) throw new YtError("unauthorized", "Richiesta non autorizzata.", 401);
		if (!deps.apiKey) throw new YtError("not_configured", "La ricerca YouTube non è configurata sul server (manca YOUTUBE_API_KEY).", 501);
		const now = deps.now?.() ?? Date.now();
		if (deps.rate) {
			const ip = (req.headers.get("x-forwarded-for") ?? "ignoto").split(",")[0].trim();
			const hits = (deps.rate.hits.get(ip) ?? []).filter((t) => now - t < deps.rate.windowMs);
			if (hits.length >= deps.rate.max) throw new YtError("rate", "Troppe ricerche in poco tempo: attendi qualche minuto.", 429);
			hits.push(now);
			deps.rate.hits.set(ip, hits);
		}
		const params = new URL(req.url).searchParams;
		const q = (params.get("q") ?? "").trim().replace(/\s+/g, " ");
		if (!q) throw new YtError("bad_request", "Scrivi cosa cercare.", 400);
		if (q.length > 100) throw new YtError("bad_request", `La ricerca è troppo lunga (massimo 100 caratteri).`, 400);
		const limit = Math.min(12, Math.max(1, Number.parseInt(params.get("limit") ?? "8", 10) || 8));
		const duration = params.get("duration");
		if (duration && ![
			"short",
			"medium",
			"long"
		].includes(duration)) throw new YtError("bad_request", "Durata non valida.", 400);
		const key = `${q.toLowerCase()}|${limit}|${duration ?? ""}`;
		const hit = deps.cache?.get(key);
		const ttl = deps.cacheTtlMs ?? 6e5;
		if (hit && now - hit.at < ttl) return json(hit.body, 200, {
			...cors,
			"cache-control": "public, max-age=600",
			"x-cache": "HIT"
		});
		const s = new URLSearchParams({
			part: "snippet",
			type: "video",
			q,
			maxResults: String(Math.min(50, limit + 6)),
			relevanceLanguage: "zh",
			videoEmbeddable: "true",
			safeSearch: "moderate",
			key: deps.apiKey,
			...duration ? { videoDuration: duration } : {}
		});
		const sRes = await deps.fetchFn(`${API}/search?${s}`);
		const sBody = await sRes.json().catch(() => null);
		if (!sRes.ok) throw mapApiError(sRes, sBody);
		const ids = (sBody.items ?? []).map((i) => i.id?.videoId).filter(Boolean);
		let vBody = { items: [] };
		if (ids.length) {
			const v = new URLSearchParams({
				part: "contentDetails,status",
				id: ids.join(","),
				key: deps.apiKey
			});
			const vRes = await deps.fetchFn(`${API}/videos?${v}`);
			vBody = await vRes.json().catch(() => null);
			if (!vRes.ok) throw mapApiError(vRes, vBody);
		}
		const body = {
			ok: true,
			query: q,
			fetched_at: new Date(now).toISOString(),
			results: normalizeResults(sBody, vBody).slice(0, limit)
		};
		deps.cache?.set(key, {
			at: now,
			body
		});
		return json(body, 200, {
			...cors,
			"cache-control": "public, max-age=600",
			"x-cache": "MISS"
		});
	} catch (e) {
		if (e instanceof YtError) return json({
			ok: false,
			error: e.code,
			message: e.message
		}, e.status, cors);
		return json({
			ok: false,
			error: "internal",
			message: "Errore imprevisto."
		}, 500, cors);
	}
}
// supabase/functions/youtube/index.ts
const cache = /* @__PURE__ */ new Map();
const rate = {
	max: 20,
	windowMs: 6e5,
	hits: /* @__PURE__ */ new Map()
};
const allowedOrigins = parseAllowedOrigins(Deno.env.get("ALLOWED_ORIGINS"));
Deno.serve((req) => handleYouTubeRequest(req, {
	fetchFn: fetch,
	apiKey: Deno.env.get("YOUTUBE_API_KEY"),
	requireKey: Deno.env.get("APP_PUBLIC_KEY") || void 0,
	allowedOrigins,
	cache,
	cacheTtlMs: 864e5,
	rate
}));
