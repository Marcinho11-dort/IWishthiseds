"""Live 2-way Telegram Bot engine for @chopon_alertbot (UZ/RU/EN menus, GPS logging, Vision AI & Migration)."""
from __future__ import annotations

import asyncio
import base64
from datetime import datetime, timezone
import json
import os
from typing import Any

import httpx

from . import innovation, visits_db
from .config import cfg
from .pasture import store

SUBS_FILE = cfg.STORAGE / "telegram_subscribers.json"
_poller_task: asyncio.Task | None = None
_stop_event: asyncio.Event | None = None


def load_subscribers() -> dict[str, dict[str, str]]:
    if not SUBS_FILE.exists():
        return {}
    try:
        data = json.loads(SUBS_FILE.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except Exception:
        return {}


def _persist_subscribers(subs: dict[str, dict[str, str]]) -> None:
    SUBS_FILE.parent.mkdir(parents=True, exist_ok=True)
    SUBS_FILE.write_text(json.dumps(subs, ensure_ascii=False, indent=2), encoding="utf-8")


def save_subscriber(chat: dict[str, Any], lang: str | None = None) -> str | None:
    cid = chat.get("id")
    if cid is None:
        return None
    key = str(cid)
    subs = load_subscribers()
    prev = subs.get(key) or {}
    name = " ".join(filter(None, [chat.get("first_name"), chat.get("last_name")])) or chat.get("title") or key
    eff_lang = (lang or prev.get("lang") or "uz").strip().lower()[:2]
    if eff_lang not in ("uz", "ru", "en"):
        eff_lang = "uz"
    subs[key] = {
        "chat_id": key,
        "name": name,
        "username": str(chat.get("username") or prev.get("username") or ""),
        "lang": eff_lang,
    }
    _persist_subscribers(subs)
    return key


def get_subscriber_lang(chat_id: str) -> str:
    subs = load_subscribers()
    lang = (subs.get(str(chat_id)) or {}).get("lang", "uz")
    return lang if lang in ("uz", "ru", "en") else "uz"


def set_subscriber_lang(chat_id: str, lang: str) -> str:
    eff = lang if lang in ("uz", "ru", "en") else "uz"
    subs = load_subscribers()
    entry = subs.get(str(chat_id)) or {"chat_id": str(chat_id), "name": str(chat_id), "username": ""}
    entry["lang"] = eff
    subs[str(chat_id)] = entry
    _persist_subscribers(subs)
    return eff


def _main_keyboard(lang: str = "uz") -> dict:
    l = lang if lang in ("uz", "ru", "en") else "uz"
    labels = {
        "uz": (
            "🌿 Zomin holati",
            "🏜️ Qizilqum holati",
            "🌪️ Chang radari",
            "🌡️ Issiqlik (THI)",
            "🧭 Ko‘chish marshruti",
            "🏆 Top 5 yaylov",
            "💰 Uglerod VM0032",
        ),
        "ru": (
            "🌿 Заамин",
            "🏜️ Кызылкум",
            "🌪️ Пыль 72ч",
            "🌡️ Стресс THI",
            "🧭 Маршрут перегона",
            "🏆 Топ-5 пастбищ",
            "💰 Углерод VM0032",
        ),
        "en": (
            "🌿 Zaamin Status",
            "🏜️ Kyzylkum Status",
            "🌪️ Dust Radar",
            "🌡️ Heat Stress (THI)",
            "🧭 Migration Route",
            "🏆 Top 5 Pastures",
            "💰 Carbon VM0032",
        ),
    }[l]
    return {
        "inline_keyboard": [
            [
                {"text": labels[0], "callback_data": "pasture:zaamin_alpine"},
                {"text": labels[1], "callback_data": "pasture:central_kyzylkum"},
            ],
            [
                {"text": labels[2], "callback_data": "dust:central_kyzylkum"},
                {"text": labels[3], "callback_data": "thi:central_kyzylkum"},
            ],
            [
                {"text": labels[4], "callback_data": "migrate:aralkum_saxaul"},
                {"text": labels[5], "callback_data": "rank:best"},
            ],
            [
                {"text": labels[6], "callback_data": "carbon:zaamin_alpine"},
            ],
            [
                {"text": "O‘zbekcha", "callback_data": "lang:uz"},
                {"text": "Русский", "callback_data": "lang:ru"},
                {"text": "English", "callback_data": "lang:en"},
            ],
        ]
    }


async def _send_msg(client: httpx.AsyncClient, chat_id: str, text: str, with_kb: bool = True, lang: str | None = None):
    token = cfg.TELEGRAM_BOT_TOKEN
    if not token:
        return
    eff_lang = lang or get_subscriber_lang(chat_id)
    payload: dict[str, Any] = {
        "chat_id": chat_id,
        "text": innovation._sanitize_persona(text),
        "parse_mode": "Markdown",
    }
    if with_kb:
        payload["reply_markup"] = _main_keyboard(eff_lang)
    try:
        r = await client.post(f"https://api.telegram.org/bot{token}/sendMessage", json=payload)
        if not r.json().get("ok"):
            payload.pop("parse_mode", None)
            await client.post(f"https://api.telegram.org/bot{token}/sendMessage", json=payload)
    except Exception:
        pass


async def _format_pasture_report(pasture_id: str, lang: str = "uz") -> str:
    snap = store.active.pasture_snapshot(pasture_id)
    sw = await store.get_live_soil_weather(pasture_id)
    sm = sw.get("soil_moisture_0_7cm_m3")
    et0 = sw.get("mean_et0_mm_day")
    water = snap["nearest_water"]["name"] if snap.get("nearest_water") else ("Qurigan manba" if lang == "uz" else "Нет воды")
    wkm = snap["nearest_water"].get("distance_km", "—") if snap.get("nearest_water") else "—"
    if lang == "uz":
        return (
            f"🌿 *{snap['name']}* ({snap['province']})\n"
            f"• Oy: *{snap['month_label']}* | Balandlik: *{snap['elevation_m']} m*\n"
            f"• NDVI: *{snap['ndvi']:.2f}* ({snap['condition']})\n"
            f"• Biomassa: *{snap['mean_biomass_kg_ha']} kg DM/ga*\n"
            f"• Eng yaqin suv: *{water}* ({wkm} km)\n"
            f"• Tuproq namligi 0–7cm: *{sm if sm is not None else 'N/A'} m³/m³* | ET0: *{et0 if et0 is not None else 'N/A'} mm/k*\n"
            f"• O‘simliklar: _{snap['dominant_flora']}_"
        )
    if lang == "ru":
        return (
            f"🌿 *{snap['name']}* ({snap['province']})\n"
            f"• Месяц: *{snap['month_label']}* | Высота: *{snap['elevation_m']} м*\n"
            f"• NDVI: *{snap['ndvi']:.2f}* ({snap['condition']})\n"
            f"• Биомасса: *{snap['mean_biomass_kg_ha']} кг/га*\n"
            f"• Водопой: *{water}* ({wkm} км)\n"
            f"• Влага почвы 0–7см: *{sm if sm is not None else 'N/A'} m³/m³* | ET0: *{et0 if et0 is not None else 'N/A'} мм/д*\n"
            f"• Флора: _{snap['dominant_flora']}_"
        )
    return (
        f"🌿 *{snap['name']}* ({snap['province']})\n"
        f"• Month: *{snap['month_label']}* | Elevation: *{snap['elevation_m']} m*\n"
        f"• NDVI: *{snap['ndvi']:.2f}* ({snap['condition']})\n"
        f"• Biomass: *{snap['mean_biomass_kg_ha']} kg DM/ha*\n"
        f"• Nearest Water: *{water}* ({wkm} km)\n"
        f"• Live Soil 0–7cm: *{sm if sm is not None else 'N/A'} m³/m³* | ET0: *{et0 if et0 is not None else 'N/A'} mm/d*\n"
        f"• Flora: _{snap['dominant_flora']}_"
    )


def _format_migration_report(pasture_id: str, lang: str = "uz") -> str:
    mig = store.active.compute_migration_routes(pasture_id, limit=2)
    orig = mig["origin"]
    lines = []
    if lang == "uz":
        lines.append(f"🧭 *Ko‘chish marshruti — {orig['pasture_name']} dan*")
        for r in mig["routes"]:
            stops = ", ".join(w["name"] for w in r["water_stops"]) or r["water_name"]
            lines.append(
                f"{r['rank']}. ➡️ *{r['pasture_name']}* ({r['distance_km']} km, ~{r['travel_days']} kun yurish)\n"
                f"   • Yem zaxirasi: *{r['dest_sustainable_days']} kun* | Suv: *{r['water_name']}* | Yo‘l bo‘yi suv: _{stops}_"
            )
    elif lang == "ru":
        lines.append(f"🧭 *Маршрут перегона от {orig['pasture_name']}*")
        for r in mig["routes"]:
            lines.append(
                f"{r['rank']}. ➡️ *{r['pasture_name']}* ({r['distance_km']} км, ~{r['travel_days']} дн пути)\n"
                f"   • Запас корма: *{r['dest_sustainable_days']} дн* | Вода: *{r['water_name']}*"
            )
    else:
        lines.append(f"🧭 *Smart Migration Corridor from {orig['pasture_name']}*")
        for r in mig["routes"]:
            lines.append(
                f"{r['rank']}. ➡️ *{r['pasture_name']}* ({r['distance_km']} km, ~{r['travel_days']} walk days)\n"
                f"   • Feed margin: *{r['dest_sustainable_days']} d* | Water: *{r['water_name']}*"
            )
    return "\n".join(lines)


async def generate_telegram_ai_reply(
    query: str,
    transport: httpx.AsyncBaseTransport | None = None,
    lang: str = "uz",
) -> str:
    """Generate a concise multilingual pastoralist reply strictly via unified GeminiClient."""
    from .gemini import GeminiClient, GeminiError, extract_text_from_steps

    summary_ctx = "; ".join(
        f"{p['name']} ({p['province']}): elev {p['elevation_m']}m"
        for p in store.active.pastures[:8]
    )
    sys_prompt = (
        f"You are AgroPulse AI inside Telegram @chopon_alertbot for Uzbekistan pastoralists (preferred default lang={lang}). "
        "NEVER mention Gemini, Google, Agnes, Groq, OpenAI, GPT, or model versions. "
        "Reply in the user's language (Uzbek, Russian, or English) in 2-4 crisp practical sentences "
        f"using AgroPulse Uzbekistan knowledge: {summary_ctx}"
    )
    client = GeminiClient(transport=transport)
    res = await client.create_interaction(
        model=cfg.GEMINI_CHAT_MODEL,
        input_turns=[{"type": "user_input", "content": [{"type": "text", "text": query[:600]}]}],
        system_instruction=sys_prompt,
        capability="telegram",
        api_version="v1",
        timeout_s=25.0,
    )
    raw_txt = extract_text_from_steps(res["steps"]).strip()
    if not raw_txt:
        raise GeminiError("gemini_malformed_output", "Telegram AI returned empty response.")
    return innovation._sanitize_persona(raw_txt)


async def _handle_command_or_text(
    client: httpx.AsyncClient,
    chat_id: str,
    text: str,
    ai_transport: httpx.AsyncBaseTransport | None = None,
):
    q = text.strip()
    ql = q.lower()
    lang = get_subscriber_lang(chat_id)

    if ql.startswith("/start") or ql.startswith("/help") or ql.startswith("/hub"):
        welcome = {
            "uz": (
                f"👋 *Salom! AgroPulse Uzbekistan AI — Cho‘pon Alert Bot ulandi!*\n\n"
                f"✅ Sizning Chat ID: `{chat_id}` (saytda `/hub?tab=alerts` ga ulandi)\n\n"
                f"Imkoniyatlar:\n"
                f"• 🌿 Istalgan O‘zbekiston yaylovi holati (NDVI, suv, tuproq)\n"
                f"• 🧭 **Ko‘chish marshruti** — zaxira yaylov va yo‘l bo‘yi suv quduqlari\n"
                f"• 📍 **Geolokatsiya yuboring** — dala kuzatuvi sayt Dala daftariga avtomatik yoziladi\n"
                f"• 📸 **O‘t yoki tuproq rasmini yuboring** — Vision AI darhol baholab saqlaydi"
            ),
            "ru": (
                f"👋 *Здравствуйте! Бот AgroPulse Uzbekistan подключён!*\n\n"
                f"✅ Ваш Chat ID: `{chat_id}`\n"
                f"Отправляйте текст, *геолокацию* (запись в полевой журнал) или *фото травы* для Vision AI анализа."
            ),
            "en": (
                f"👋 *Welcome to AgroPulse Uzbekistan @chopon_alertbot!*\n\n"
                f"✅ Chat ID: `{chat_id}`\n"
                f"Send any question, share *Location* (logs directly to Field Notebook), or send a *grass photo* for Vision AI."
            ),
        }[lang]
        await _send_msg(client, chat_id, welcome, lang=lang)
        return

    if ql.startswith("/zaamin") or "zaamin" in ql or "zomin" in ql:
        await _send_msg(client, chat_id, await _format_pasture_report("zaamin_alpine", lang), lang=lang)
        return
    if ql.startswith("/kyzylkum") or "kyzylkum" in ql or "qizilqum" in ql:
        await _send_msg(client, chat_id, await _format_pasture_report("central_kyzylkum", lang), lang=lang)
        return
    if ql.startswith("/ustyurt") or "ustyurt" in ql or "muynak" in ql or "mo‘ynoq" in ql:
        await _send_msg(client, chat_id, await _format_pasture_report("ustyurt_muynak", lang), lang=lang)
        return
    if ql.startswith("/migrate") or "ko‘ch" in ql or "ko'ch" in ql or "marshrut" in ql or "перегон" in ql or "migrat" in ql:
        pid = "ustyurt_muynak" if ("ustyurt" in ql or "muynak" in ql) else "aralkum_saxaul"
        await _send_msg(client, chat_id, _format_migration_report(pid, lang), lang=lang)
        return
    if ql.startswith("/dust") or "dust" in ql or "chang" in ql:
        d = await innovation.get_dust_and_restoration("central_kyzylkum", 200)
        dr = d["dust_radar"]
        await _send_msg(
            client,
            chat_id,
            f"🌪️ *Chang-tuz radari — {d['pasture_name']}*\n"
            f"• Hozirgi chang: *{dr['current_dust_ug_m3']} µg/m³* ({dr['risk_level']})\n"
            f"• PM10 / PM2.5: *{dr['current_pm10_ug_m3']} / {dr['current_pm2_5_ug_m3']} µg/m³*\n"
            f"• 72 soatlik cho‘qqi: *{dr['peak_72h_dust_ug_m3']} µg/m³* | Shamol: *{d['nasa_power']['wind_2m_ms']} m/s*",
            lang=lang,
        )
        return
    if ql.startswith("/thi") or "heat" in ql or "issiq" in ql or "thi" in ql:
        t = await innovation.get_thi_and_gdd_forecast("central_kyzylkum")
        await _send_msg(
            client,
            chat_id,
            f"🌡️ *Issiqlik stressi (THI) — {t['pasture_name']}*\n"
            f"• Hozirgi THI: *{t['current_thi']}* ({t['stress_level']})\n"
            f"• 24 soatlik cho‘qqi: *{t['peak_24h_thi']}* | Xavfsiz oyna: *{t['recommended_grazing_window']}*\n"
            f"• 7 kunlik o‘t o‘sishi: *{t['daily_grass_growth_kg_ha_day']} kg DM/ga/kun*",
            lang=lang,
        )
        return
    if ql.startswith("/carbon") or "carbon" in ql or "uglerod" in ql:
        c = innovation.calculate_carbon_credits("zaamin_alpine", 2500, 10, 26, "saxaul_silvopasture")
        await _send_msg(
            client,
            chat_id,
            f"💰 *Verra VM0032 Uglerod — {c['pasture_name']} (2,500 ga / 10 yil)*\n"
            f"• Sof sur’at: *{c['net_vcu_rate_tco2e_ha_yr']} tCO₂e/ga/yil* | Jami VCU: *{c['total_vcu_tco2e']:,} tCO₂e*\n"
            f"• Sof daromad: *${c['net_revenue_usd']:,}* (72% chorvadorlarga: *${c['herder_cooperative_share_usd']:,}*)",
            lang=lang,
        )
        return
    if ql.startswith("/status") or "rank" in ql or "eng yaxshi" in ql or "best" in ql or "top" in ql:
        rk = store.active.rank_pastures("ndvi", "best", None, 5)
        lines = [f"🏆 *Top 5 O‘zbekiston yaylovlari ({rk['month_label']}):*"]
        for i, item in enumerate(rk["ranked"], 1):
            lines.append(f"{i}. *{item['name']}* ({item['province']}) — NDVI `{item['ndvi']:.2f}` · {item['mean_biomass_kg_ha']} kg/ga")
        await _send_msg(client, chat_id, "\n".join(lines), lang=lang)
        return

    # General AI answer via unified GeminiClient strictly as AgroPulse AI
    reply_txt = (
        f"🌿 Xabaringiz qabul qilindi: _{q[:120]}_\n\n"
        f"Quyidagi tezkor tugmalardan foydalaning yoki yaylov nomini yozing."
    )
    if cfg.GEMINI_API_KEY or ai_transport is not None:
        try:
            reply_txt = await generate_telegram_ai_reply(q, transport=ai_transport, lang=lang)
        except Exception as e:
            reply_txt = f"🌿 AgroPulse AI: {e}"
    await _send_msg(client, chat_id, reply_txt, lang=lang)


async def _handle_location(client: httpx.AsyncClient, chat_id: str, loc: dict[str, Any], sender_name: str = "telegram"):
    lang = get_subscriber_lang(chat_id)
    lat = float(loc["latitude"])
    lon = float(loc["longitude"])
    match = store.active.nearest_pasture_by_coords(lat, lon)
    p = match["pasture"]
    dist = match["distance_km"]
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    saved = visits_db.add_visit({
        "dataset_version": store.active.version,
        "pasture_id": p["id"],
        "pasture_name": p["name"],
        "visit_date": today,
        "water_status": "available" if store.active.water_assessment(p)["nearest_water"] else "dry",
        "note": f"Telegram GPS ({lat:.4f}, {lon:.4f}), zona markazidan {dist} km",
        "lat": lat,
        "lon": lon,
        "source": "telegram",
        "author": sender_name or chat_id,
    })
    rep = await _format_pasture_report(p["id"], lang)
    prefix = {
        "uz": f"📍 *GPS kuzatuv Dala daftariga saqlandi!* (`{saved['id']}` · {dist} km)\n\n",
        "ru": f"📍 *GPS-наблюдение сохранено в журнал!* (`{saved['id']}` · {dist} км)\n\n",
        "en": f"📍 *GPS visit saved to Field Notebook!* (`{saved['id']}` · {dist} km)\n\n",
    }[lang]
    await _send_msg(client, chat_id, prefix + rep, lang=lang)


async def _handle_photo(client: httpx.AsyncClient, chat_id: str, photos: list[dict]):
    token = cfg.TELEGRAM_BOT_TOKEN
    if not token or not photos:
        return
    lang = get_subscriber_lang(chat_id)
    await _send_msg(client, chat_id, "🔬 *AgroPulse Vision AI* rasmingizni tahlil qilmoqda...", with_kb=False, lang=lang)
    try:
        best = photos[-1]
        gf = await client.get(f"https://api.telegram.org/bot{token}/getFile", params={"file_id": best["file_id"]})
        fpath = (gf.json().get("result") or {}).get("file_path")
        if not fpath:
            return
        img_resp = await client.get(f"https://api.telegram.org/file/bot{token}/{fpath}")
        img_resp.raise_for_status()
        b64 = base64.b64encode(img_resp.content).decode("ascii")
        cv_est = {
            "exg_mean": 0.14,
            "vari_mean": 0.08,
            "gli_mean": 0.11,
            "green_cover_pct": 42.0,
            "dry_litter_pct": 28.0,
            "bare_soil_pct": 26.0,
            "salinity_crust_pct": 4.0,
        }
        res = await innovation.analyze_vision_photo(b64, "image/jpeg", "zaamin_alpine", cv_est)
        d = res["diagnosis"]
        visits_db.add_visit({
            "dataset_version": store.active.version,
            "pasture_id": "zaamin_alpine",
            "pasture_name": store.active.resolve_pasture("zaamin_alpine")["name"],
            "visit_date": datetime.now(timezone.utc).strftime("%Y-%m-%d"),
            "water_status": "unknown",
            "note": f"Telegram Vision ({d['condition_grade']}): {d['estimated_biomass_kg_ha']} kg/ha — {d['grazing_verdict']}",
            "photo_b64": f"data:image/jpeg;base64,{b64}" if len(b64) < 350_000 else "",
            "source": "telegram",
            "author": chat_id,
        })
        msg = (
            f"📸 *AgroPulse Vision AI Diagnostika (Dala daftariga yozildi)*\n"
            f"• Holat: *{d['condition_grade']}* | Hukm: *{d['grazing_verdict']}*\n"
            f"• Biomassa: *{d['estimated_biomass_kg_ha']:,} kg DM/ga* | Sig‘im: *{d['recommended_sheep_per_ha_30d']} qo‘y/ga*\n"
            f"• O‘simliklar: _{', '.join(d.get('detected_species', []))}_\n"
            f"• Tuproq: {d['soil_crust_diagnosis']}\n\n"
            f"{d['agronomist_summary']}"
        )
        await _send_msg(client, chat_id, msg, lang=lang)
    except Exception:
        await _send_msg(client, chat_id, "⚠️ Rasmni qayta ishlashda vaqtinchalik xatolik yuz berdi.", lang=lang)


async def _poll_loop():
    token = cfg.TELEGRAM_BOT_TOKEN
    if not token:
        return
    offset = 0
    async with httpx.AsyncClient(timeout=25.0) as client:
        try:
            await client.get(f"https://api.telegram.org/bot{token}/deleteWebhook")
        except Exception:
            pass
        while _stop_event and not _stop_event.is_set():
            try:
                r = await client.get(
                    f"https://api.telegram.org/bot{token}/getUpdates",
                    params={"offset": offset, "timeout": 15, "limit": 20},
                )
                if r.status_code != 200:
                    await asyncio.sleep(4)
                    continue
                for upd in r.json().get("result") or []:
                    offset = max(offset, int(upd["update_id"]) + 1)
                    if "callback_query" in upd:
                        cb = upd["callback_query"]
                        cid = save_subscriber((cb.get("message") or {}).get("chat") or {})
                        data = str(cb.get("data") or "")
                        try:
                            await client.post(
                                f"https://api.telegram.org/bot{token}/answerCallbackQuery",
                                json={"callback_query_id": cb["id"]},
                            )
                        except Exception:
                            pass
                        if cid and ":" in data:
                            kind, val = data.split(":", 1)
                            cur_lang = get_subscriber_lang(cid)
                            if kind == "lang":
                                new_l = set_subscriber_lang(cid, val)
                                confirm = {"uz": "✅ Til: O‘zbekcha", "ru": "✅ Язык: Русский", "en": "✅ Language: English"}[new_l]
                                await _send_msg(client, cid, confirm, lang=new_l)
                            elif kind == "pasture":
                                await _send_msg(client, cid, await _format_pasture_report(val, cur_lang), lang=cur_lang)
                            elif kind == "migrate":
                                await _send_msg(client, cid, _format_migration_report(val, cur_lang), lang=cur_lang)
                            elif kind == "dust":
                                await _handle_command_or_text(client, cid, "/dust")
                            elif kind == "thi":
                                await _handle_command_or_text(client, cid, "/thi")
                            elif kind == "carbon":
                                await _handle_command_or_text(client, cid, "/carbon")
                            elif kind == "rank":
                                await _handle_command_or_text(client, cid, "/status")
                        continue

                    msg = upd.get("message") or upd.get("channel_post")
                    if not msg:
                        continue
                    cid = save_subscriber(msg.get("chat") or {})
                    if not cid:
                        continue
                    sender = str((msg.get("chat") or {}).get("username") or (msg.get("chat") or {}).get("first_name") or cid)
                    if msg.get("location"):
                        await _handle_location(client, cid, msg["location"], sender)
                    elif msg.get("photo"):
                        await _handle_photo(client, cid, msg["photo"])
                    elif msg.get("text"):
                        await _handle_command_or_text(client, cid, msg["text"])
            except asyncio.CancelledError:
                break
            except Exception:
                await asyncio.sleep(3)


def start_poller():
    global _poller_task, _stop_event
    if os.environ.get("PYTEST_CURRENT_TEST") or not cfg.TELEGRAM_BOT_TOKEN:
        return
    if _poller_task and not _poller_task.done():
        return
    _stop_event = asyncio.Event()
    _poller_task = asyncio.create_task(_poll_loop())


async def stop_poller():
    global _poller_task, _stop_event
    if _stop_event:
        _stop_event.set()
    if _poller_task and not _poller_task.done():
        _poller_task.cancel()
        try:
            await _poller_task
        except asyncio.CancelledError:
            pass
    _poller_task = None
