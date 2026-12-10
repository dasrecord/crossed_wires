"use client";

import { Check, Save, Zap } from "lucide-react";
import { useState, type FormEvent } from "react";
import { type Action, type Settings, type View } from "@/lib/game/types";
import { Modal } from "./ui";

export const ruleNames = { classic: "Classic", double: "Double Trouble", stakes: "High Stakes" };
export const packNames = { everyday: "Everyday", holiday: "Holiday", food: "Food", movies: "Movies", custom: "Family / custom" };
export const timerNames = { off: "Untimed", separate: "Clue + guess clocks", turn: "Turn clock", bank: "Team time banks" };
export type Send = (action: Action) => Promise<boolean>;

export function SettingsDialog({ view, busy, send, close, editPracticeSettings, saveError }: { view: View; busy: boolean; send: Send; close: () => void; editPracticeSettings?: () => void; saveError?: string }) {
  const [settings, setSettings] = useState<Settings>(view.settings);
  const [words, setWords] = useState(view.settings.customWords.join("\n")); const [error, setError] = useState("");
  const editable = !view.match && view.hostId === view.you;
  function change<Key extends keyof Settings>(key: Key, value: Settings[Key]) { setSettings((current) => ({ ...current, [key]: value })); }
  async function save(event: FormEvent) {
    event.preventDefault(); setError("");
    const customWords = words.split(/[,\n]+/).map((word) => word.trim().toUpperCase()).filter(Boolean);
    if (settings.pack === "custom" && new Set(customWords).size < 25) { setError("Add at least 25 different words."); return; }
    if (await send({ type: "settings", settings: { ...settings, customWords } })) close();
  }
  return <Modal title={editable ? "Table settings" : "Match settings"} close={close}>
    {(error || saveError) && <div className="notice error" role="alert">{error || saveError}</div>}
    {!editable && <div className="notice">{view.match ? "Settings can be changed between rounds." : "Only the host can change settings."}{view.match && editPracticeSettings && <button className="button full" type="button" onClick={editPracticeSettings}>End practice round and edit settings</button>}</div>}
    <form onSubmit={save} className="settings-fields">
      <label className="field">Rules<select aria-label="Rules" disabled={!editable || busy} value={settings.rule} onChange={(event) => change("rule", event.target.value as Settings["rule"])}>{Object.entries(ruleNames).map(([key, name]) => <option key={key} value={key}>{name}</option>)}</select></label>
      <label className="field">Word pack<select aria-label="Word pack" disabled={!editable || busy} value={settings.pack} onChange={(event) => change("pack", event.target.value as Settings["pack"])}>{Object.entries(packNames).map(([key, name]) => <option key={key} value={key}>{name}</option>)}</select></label>
      {settings.pack === "custom" && editable && <label className="field">Family words / one per line<textarea rows={7} value={words} maxLength={8000} placeholder="KAYLA&#10;CABIN&#10;PANCAKES" onChange={(event) => setWords(event.target.value)} required /></label>}
      <label className="field">Extra players<select disabled={!editable || busy} value={settings.overflow} onChange={(event) => change("overflow", event.target.value as Settings["overflow"])}><option value="queue">Four seats + queue</option><option value="teams">Expanded teams</option></select></label>
      <label className="field">Timer<select aria-label="Timer" disabled={!editable || busy} value={settings.timer} onChange={(event) => change("timer", event.target.value as Settings["timer"])}>{Object.entries(timerNames).map(([key, name]) => <option key={key} value={key}>{name}</option>)}</select></label>
      {editable && <button className="button" type="button" disabled={busy} onClick={() => setSettings((current) => ({ ...current, timer: "separate", clueSeconds: 30, guessSeconds: 45 }))}><Zap size={16} />Blitz preset</button>}
      {settings.timer === "separate" && <div className="field-pair">{(["clueSeconds", "guessSeconds"] as const).map((key) => <label className="field" key={key}>{key === "clueSeconds" ? "Clue seconds" : "Guess seconds"}<input type="number" min={10} max={600} value={settings[key]} disabled={!editable || busy} onChange={(event) => change(key, Number(event.target.value))} required /></label>)}</div>}
      {settings.timer === "turn" && <label className="field">Seconds per turn<input type="number" min={15} max={900} value={settings.turnSeconds} disabled={!editable || busy} onChange={(event) => change("turnSeconds", Number(event.target.value))} required /></label>}
      {settings.timer === "bank" && <label className="field">Seconds per team<input type="number" min={30} max={3600} value={settings.bankSeconds} disabled={!editable || busy} onChange={(event) => change("bankSeconds", Number(event.target.value))} required /></label>}
      {editable ? <button className="button primary full" disabled={busy}><Save size={16} />Save settings</button> : <button type="button" className="button full" onClick={close}><Check size={16} />Done</button>}
    </form>
  </Modal>;
}