"use strict";
(() => {
const $ = s => document.querySelector(s);
const SITZUNG = "portal-sitzung", AKTIV = "portal-aktiv", WARTEN = 30 * 60_000;
const SYMBOLE = {app: "Kacheln", personen: "Personen", diagramm: "Diagramm", auto: "Auto", lkw: "Lkw", warnung: "Gefahrgut",
  dokument: "Dokument", kalender: "Kalender", euro: "Euro", schild: "Sicherheit"};
const FARBEN = {grau: "Grau", orange: "Orange", blau: "Blau", gruen: "Grün", rot: "Rot", lila: "Lila"};

let sb, faktorId = null, apps = [], rolle = null, ordnen = false, aktuelle = null;
let neuesPasswort = /[#&]type=recovery(&|$)/.test(location.hash);
const linkFehler = /[#&]error(_code)?=/.test(location.hash);

function zeige(name){
  for (const v of document.querySelectorAll("[id^=v-]")) v.hidden = v.id !== "v-" + name;
}
function hinweis(titel, text, knopf, aktion){
  $("#hinweisTitel").textContent = titel; $("#hinweisText").textContent = text;
  const k = $("#hinweisKnopf"); k.hidden = !knopf; k.textContent = knopf || ""; k.onclick = aktion || null;
  zeige("hinweis");
}
function melde(wo, text, gut){ const m = $(wo + " .meldung"); m.textContent = text || ""; m.classList.toggle("gut", !!gut); }
function deutsch(e){
  const t = String(e?.message || e), c = e?.code || "";
  if (c === "invalid_credentials" || /invalid login/i.test(t)) return "E-Mail oder Passwort ist falsch.";
  if (c === "mfa_verification_failed" || /invalid totp/i.test(t)) return "Der Code stimmt nicht. Bitte den aktuellen Code eingeben.";
  if (e?.status === 429 || /rate limit/i.test(t)) return "Zu viele Versuche. Bitte einige Minuten warten.";
  if (c === "weak_password") return "Das Passwort ist zu schwach. Bitte ein längeres wählen.";
  if (c === "same_password") return "Das neue Passwort muss sich vom bisherigen unterscheiden.";
  if (e?.name === "AuthRetryableFetchError" || /fetch|network|load failed/i.test(t)) return "Keine Verbindung zum Server. Bitte Internet prüfen.";
  return "Das hat nicht geklappt: " + t;
}
// Formular absenden: Knopf sperren, Fehler anzeigen
function formular(id, aktion){
  $(id).addEventListener("submit", async ev => {
    ev.preventDefault();
    const k = $(id + " .haupt"); if (k.disabled) return;
    k.disabled = true; melde(id, "");
    try { await aktion(); } catch (e) { melde(id, deutsch(e)); } finally { k.disabled = false; }
  });
}
const pruefe = ({data, error}) => { if (error) throw error; return data; };

/* ---------- Sitzung ---------- */
async function abmelden(){
  try { await Promise.race([sb.auth.signOut({scope: "local"}), new Promise(r => setTimeout(r, 3000))]); } catch {}
  sessionStorage.removeItem(SITZUNG); sessionStorage.removeItem(AKTIV);
  location.replace(location.pathname);
}
const abgelaufen = () => { const t = +sessionStorage.getItem(AKTIV); return t > 0 && Date.now() - t > WARTEN; };
function ablaufPruefen(){
  if (sessionStorage.getItem(SITZUNG) && abgelaufen()) { $("#apps").replaceChildren(); zeige("laden"); abmelden(); return true; }
  return false;
}
function aktiv(){ if (sessionStorage.getItem(SITZUNG) && !ablaufPruefen()) sessionStorage.setItem(AKTIV, Date.now()); }

/* ---------- Ablauf: Passwort → Code → Portal ---------- */
async function weiter(){
  const {session} = pruefe(await sb.auth.getSession());
  if (!session) {
    zeige("login");
    if (linkFehler) melde("#loginForm", "Der Link ist ungültig oder abgelaufen. Bitte einen neuen anfordern.");
    return;
  }
  if (!sessionStorage.getItem(AKTIV)) sessionStorage.setItem(AKTIV, Date.now());
  const stufe = pruefe(await sb.auth.mfa.getAuthenticatorAssuranceLevel());
  if (stufe.currentLevel !== "aal2") return codeSchritt();
  if (neuesPasswort) return zeige("neupw");
  return portal();
}

async function codeSchritt(){
  const f = pruefe(await sb.auth.mfa.listFactors());
  const fertig = f.totp.find(x => x.status === "verified");
  $("#code").value = ""; melde("#codeForm", ""); $("#einrichten").hidden = !!fertig;
  if (fertig) {
    faktorId = fertig.id;
    $("#codeTitel").textContent = "Bestätigungscode";
    $("#codeText").textContent = "Bitte den aktuellen Code aus Ihrer Code-App eingeben (Eintrag „GCF“).";
  } else {
    for (const x of f.all.filter(x => x.status !== "verified")) pruefe(await sb.auth.mfa.unenroll({factorId: x.id}));
    const neu = pruefe(await sb.auth.mfa.enroll({factorType: "totp", issuer: "GCF", friendlyName: "GCF " + new Date().toISOString()}));
    faktorId = neu.id;
    $("#codeTitel").textContent = "Zweiten Faktor einrichten";
    $("#codeText").textContent = "Scannen Sie den QR-Code, zum Beispiel mit der iPhone-Kamera für die App „Passwörter“. Geben Sie danach den angezeigten Code ein.";
    $("#qr").src = neu.totp.qr_code; $("#geheim").textContent = neu.totp.secret;
    const uri = neu.totp.uri || ""; $("#otpLink").hidden = !uri.startsWith("otpauth://"); if (!$("#otpLink").hidden) $("#otpLink").href = uri;
  }
  zeige("code"); $("#code").focus();
}

/* ---------- Portal ---------- */
async function portal(){
  rolle = pruefe(await sb.rpc("portal_rolle"));
  if (!rolle) return hinweis("Kein Zugriff", "Ihr Zugang ist noch nicht für das Portal freigeschaltet.", "Abmelden", abmelden);
  await laden();
  $("#bearbeiten").hidden = rolle !== "admin";
  zeige("portal");
}
async function laden(){
  apps = pruefe(await sb.from("portal_apps").select("id,name,beschreibung,adresse,symbol,farbe,position").order("position").order("name"));
  zeichne();
}
function el(tag, klasse, text){ const e = document.createElement(tag); if (klasse) e.className = klasse; if (text != null) e.textContent = text; return e; }
function symbol(name, farbe){
  const s = el("span", "symbol f-" + (FARBEN[farbe] ? farbe : "grau")); s.setAttribute("aria-hidden", "true");
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg"), u = document.createElementNS("http://www.w3.org/2000/svg", "use");
  u.setAttribute("href", "#i-" + (SYMBOLE[name] ? name : "app")); svg.append(u); s.append(svg); return s;
}
const sicher = a => { try { return new URL(a).protocol === "https:"; } catch { return false; } };
function zeichne(){
  $("#apps").replaceChildren(...apps.map((a, i) => {
    const li = el("li"), k = el(ordnen ? "button" : "a", "kachel"), t = el("span");
    t.append(el("strong", "", a.name)); if (a.beschreibung) t.append(el("small", "", a.beschreibung));
    k.append(symbol(a.symbol, a.farbe), t); li.append(k);
    if (ordnen) {
      k.type = "button"; k.setAttribute("aria-label", a.name + " bearbeiten"); k.onclick = () => dialog(a);
      const o = el("div", "ordnen");
      for (const [txt, d] of [["Nach vorn", -1], ["Nach hinten", 1]]) {
        const b = el("button", "", txt); b.type = "button"; b.setAttribute("aria-label", a.name + ": " + txt.toLowerCase());
        b.disabled = !apps[i + d]; b.onclick = () => verschiebe(i, d); o.append(b);
      }
      li.append(o);
    } else if (sicher(a.adresse)) {   // gleiche Registerkarte: nach dem Abmelden geht es zurück zum Portal
      const u = new URL(a.adresse); u.searchParams.set("von", "portal");   // Merker für Apps mit eigener Anmeldung (Kundendatenbank)
      k.href = u.href; k.rel = "noreferrer";
    }
    return li;
  }));
  if (ordnen) {
    const li = el("li"), b = el("button", "kachel neu"); b.type = "button"; b.append(symbol("app", "grau"), el("strong", "", "App hinzufügen"));
    b.onclick = () => dialog(null); li.append(b); $("#apps").append(li);
  }
  $("#leer").hidden = ordnen || apps.length > 0;
  $("#leer").textContent = rolle === "admin" ? "Noch keine Apps. Über „Bearbeiten“ fügen Sie die erste hinzu." : "Noch keine Apps eingetragen.";
  $("#bearbeiten").textContent = ordnen ? "Fertig" : "Bearbeiten"; $("#bearbeiten").setAttribute("aria-pressed", ordnen);
}
// RLS liefert bei fehlendem Recht keinen Fehler, sondern 0 Zeilen: deshalb das Ergebnis prüfen
const geaendert = r => { if (!pruefe(r).length) throw new Error("Keine Berechtigung oder die App wurde inzwischen entfernt."); };
async function verschiebe(i, d){
  for (const b of document.querySelectorAll(".ordnen button")) b.disabled = true;
  const neu = [...apps]; [neu[i], neu[i + d]] = [neu[i + d], neu[i]];
  $("#status").textContent = "";
  try {
    for (const [p, a] of neu.entries()) if (a.position !== p + 1) geaendert(await sb.from("portal_apps").update({position: p + 1}).eq("id", a.id).select("id"));
    await laden();
  } catch (e) { $("#status").textContent = deutsch(e); await laden().catch(zeichne); }
}
function dialog(a){
  aktuelle = a; melde("#appForm", "");
  $("#dlgTitel").textContent = a ? "App bearbeiten" : "App hinzufügen"; $("#a_loeschen").hidden = !a;
  for (const f of ["name", "adresse", "beschreibung"]) $("#a_" + f).value = a?.[f] || "";
  $("#a_symbol").value = SYMBOLE[a?.symbol] ? a.symbol : "app"; $("#a_farbe").value = FARBEN[a?.farbe] ? a.farbe : "grau";
  $("#appDialog").showModal();
}

/* ---------- Verknüpfungen ---------- */
function start(){
  if (window.top !== window.self) return hinweis("Nicht verfügbar", "Das Portal kann nicht innerhalb einer anderen Seite angezeigt werden.");
  const c = window.PORTAL_CONFIG || {};
  if (!c.supabaseUrl || !c.supabaseKey) return hinweis("Portal noch nicht eingerichtet", "Bitte die beiden Supabase-Werte in der Datei config.js eintragen.");
  if (/^sb_secret_/.test(c.supabaseKey)) return hinweis("Falscher Schlüssel", "In config.js steht ein geheimer Schlüssel. Bitte sofort in Supabase ersetzen und den „Publishable key“ eintragen.");

  // sessionStorage: Die Sitzung endet mit dem Fenster und ist für andere Fenster nicht lesbar.
  sb = supabase.createClient(c.supabaseUrl, c.supabaseKey, {auth: {storage: window.sessionStorage, storageKey: SITZUNG, flowType: "implicit"}});
  if (ablaufPruefen()) return;

  for (const [id, liste] of [["#a_symbol", SYMBOLE], ["#a_farbe", FARBEN]])
    $(id).append(...Object.entries(liste).map(([w, t]) => new Option(t, w)));

  formular("#loginForm", async () => {
    pruefe(await sb.auth.signInWithPassword({email: $("#email").value.trim(), password: $("#passwort").value}));
    $("#passwort").value = ""; sessionStorage.setItem(AKTIV, Date.now()); await weiter();
  });
  formular("#codeForm", async () => {
    const code = $("#code").value.replace(/\D/g, "");
    if (code.length !== 6) return melde("#codeForm", "Der Code hat 6 Ziffern.");
    try { pruefe(await sb.auth.mfa.challengeAndVerify({factorId: faktorId, code})); }
    catch (e) { $("#code").value = ""; $("#code").focus(); throw e; }
    $("#qr").removeAttribute("src"); $("#otpLink").removeAttribute("href"); $("#geheim").textContent = "";
    await weiter();
  });
  $("#code").addEventListener("input", () => { if (/^\d{3}\s?\d{3}$/.test($("#code").value)) $("#codeForm").requestSubmit(); });
  formular("#pwForm", async () => {
    if ($("#pw1").value !== $("#pw2").value) return melde("#pwForm", "Die beiden Passwörter stimmen nicht überein.");
    pruefe(await sb.auth.updateUser({password: $("#pw1").value}));
    neuesPasswort = false; $("#pwForm").reset(); await portal(); $("#status").textContent = "Passwort geändert."; $("#status").classList.add("gut");
  });
  formular("#appForm", async () => {
    const z = {name: $("#a_name").value.trim(), adresse: $("#a_adresse").value.trim(), beschreibung: $("#a_beschreibung").value.trim(),
      symbol: $("#a_symbol").value, farbe: $("#a_farbe").value};
    if (!z.name) return melde("#appForm", "Bitte einen Namen eingeben.");
    if (!sicher(z.adresse)) return melde("#appForm", "Die Adresse muss mit https:// beginnen.");
    const t = sb.from("portal_apps");
    geaendert(aktuelle ? await t.update(z).eq("id", aktuelle.id).select("id")
      : await t.insert({...z, position: Math.max(0, ...apps.map(a => a.position)) + 1}).select("id"));
    $("#appDialog").close(); await laden();
  });
  $("#a_abbrechen").onclick = () => $("#appDialog").close();
  $("#a_loeschen").onclick = async () => {
    if (!confirm(`„${aktuelle.name}“ aus dem Portal entfernen? Die App selbst bleibt bestehen.`)) return;
    try { geaendert(await sb.from("portal_apps").delete().eq("id", aktuelle.id).select("id")); $("#appDialog").close(); await laden(); }
    catch (e) { melde("#appForm", deutsch(e)); }
  };
  $("#vergessen").onclick = async () => {
    const email = $("#email"); if (!email.reportValidity()) return;
    const {error} = await sb.auth.resetPasswordForEmail(email.value.trim(), {redirectTo: location.origin + location.pathname});
    melde("#loginForm", error ? deutsch(error) : "Falls ein Zugang besteht, ist eine E-Mail mit einem Link unterwegs.", !error);
  };
  $("#bearbeiten").onclick = () => { ordnen = !ordnen; $("#status").textContent = ""; zeichne(); };
  $("#pwAendern").onclick = () => { melde("#pwForm", ""); $("#status").textContent = ""; zeige("neupw"); };
  $("#pwAbbrechen").onclick = () => { $("#pwForm").reset(); neuesPasswort = false; versuche(portal); };
  for (const b of document.querySelectorAll(".abmelden")) b.onclick = abmelden;

  for (const ev of ["pointerdown", "keydown"]) addEventListener(ev, aktiv, {passive: true});
  document.addEventListener("visibilitychange", () => { if (!document.hidden) ablaufPruefen(); });
  setInterval(ablaufPruefen, 20_000);
  sb.auth.onAuthStateChange(ev => { if (ev === "SIGNED_OUT" && !$("#v-portal").hidden) setTimeout(() => location.replace(location.pathname)); });
  versuche(weiter);
}
const versuche = f => f().catch(e => hinweis("Verbindung fehlgeschlagen", deutsch(e), "Erneut versuchen", () => location.reload()));

start();
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
})();
