import { describe, it, expect } from 'vitest';
import { createTodoStore, formatDay, TODOS_KEY } from '../src/settings/todos.js';
import { TODO_SEEDS } from '../src/settings/todo-seeds.js';

const store = () => {
  const d = {};
  return { d, getItem: (k) => d[k] ?? null, setItem: (k, v) => (d[k] = v) };
};

describe('Dettagli da affinare', () => {
  it('voci iniziali: tutte presenti, la più recente in alto, a pari data nell’ordine dato', () => {
    const t = createTodoStore(store(), TODO_SEEDS);
    expect(t.list().map((i) => i.id.replace('seed-', ''))).toEqual([
      'A1',
      'A2',
      'A7',
      'A8',
      'A3',
      'A4',
      'A5',
      'A6',
    ]);
    expect(t.list()[0].created).toBe('2026-12-11');
    expect(t.list().at(-1).created).toBe('2026-12-09');
  });
  it('A1 ha i passi in ordine con i comandi copiabili e la raccomandazione sulla chiave', () => {
    const a1 = createTodoStore(store(), TODO_SEEDS).list()[0];
    const cmds = a1.steps.filter((s) => s.cmd).map((s) => s.cmd);
    expect(cmds[0]).toBe('git pull origin main');
    expect(cmds).toContain('npx supabase functions deploy feed');
    expect(a1.steps.at(-1).text).toMatch(/sb_publishable_.*mai sb_secret_/);
  });
  it('nessun segreto nelle voci iniziali', () => {
    expect(JSON.stringify(TODO_SEEDS)).not.toMatch(/sb_secret_[A-Za-z0-9]{8}|service_role_key/);
  });
  it('aggiunta: titolo obbligatorio, data di creazione, in cima se più recente', () => {
    const t = createTodoStore(store(), []);
    expect(() => t.add({ title: '  ' })).toThrow();
    t.add({ title: 'Vecchia', created: '2026-01-01' });
    const n = t.add({ title: 'Nuova', created: '2026-12-12', steps: [{ text: 'fai', cmd: 'ls' }] });
    expect(t.list().map((i) => i.title)).toEqual(['Nuova', 'Vecchia']);
    expect(n.steps).toEqual([{ text: 'fai', cmd: 'ls' }]);
  });
  it('eliminazione: la voce sparisce, resta eliminata dopo il ricaricamento e non viene riseminata', () => {
    const st = store();
    const t = createTodoStore(st, TODO_SEEDS);
    expect(t.remove('seed-A3')).toBe(true);
    expect(t.remove('seed-A3')).toBe(false);
    const again = createTodoStore(st, TODO_SEEDS);
    expect(again.list().map((i) => i.id)).not.toContain('seed-A3');
    expect(again.list()).toHaveLength(7);
  });
  it('apertura dei dettagli: si apre e si chiude, solo per voci esistenti', () => {
    const t = createTodoStore(store(), TODO_SEEDS);
    expect(t.isOpen('seed-A1')).toBe(false);
    expect(t.toggle('seed-A1')).toBe(true);
    expect(t.isOpen('seed-A1')).toBe(true);
    expect(t.toggle('seed-A1')).toBe(false);
    expect(t.toggle('non-esiste')).toBe(false);
  });
  it('restano sul dispositivo: una sola chiave, fuori dalla libreria condivisa; JSON corrotto non rompe', () => {
    const st = store();
    createTodoStore(st, TODO_SEEDS);
    expect(Object.keys(st.d)).toEqual([TODOS_KEY]);
    st.d[TODOS_KEY] = '{non json';
    expect(createTodoStore(st, []).list()).toEqual([]);
  });
  it('data in giorno/mese/anno', () => {
    expect(formatDay('2026-12-09')).toBe('09/12/2026');
    expect(formatDay('x')).toBe('');
  });
});
