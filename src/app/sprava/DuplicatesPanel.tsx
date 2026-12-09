'use client';

// Možné duplicity kontaktů (crm/slouceni-kontaktu). Sloučení nic nemaže: duplikát se
// schová a jeho nabídky, zakázky a e-maily přejdou na vybraný hlavní záznam.

import { useState } from 'react';
import type { DuplicateGroup, DuplicateReason } from '@/lib/quotes/merge';
import ActionForm, { type ActionState } from './ActionForm';

type Action = (prev: ActionState, formData: FormData) => Promise<ActionState>;

const REASON: Record<DuplicateReason, string> = {
  email: 'stejný e-mail',
  telefon: 'stejný telefon',
  jmeno: 'stejné jméno',
  domena: 'stejná firemní doména',
};

function fmt(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return isNaN(d.getTime()) ? '—' : d.toLocaleDateString('cs-CZ');
}

function Group({ group, mergeAction, distinctAction }: { group: DuplicateGroup; mergeAction: Action; distinctAction: Action }) {
  const [keepId, setKeepId] = useState(group.primaryId);
  return (
    <div className="border-2 border-neutral-light rounded-2xl p-4 space-y-3">
      <p className="text-[10px] font-black uppercase tracking-widest text-neutral-dark/40">{group.reasons.map((r) => REASON[r]).join(' · ')}</p>
      <ul className="space-y-2">
        {group.members.map((m) => (
          <li key={m.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
            <label className="flex items-center gap-2 font-bold text-neutral-dark min-w-48">
              <input type="radio" name={`keep-${group.primaryId}`} checked={keepId === m.id} onChange={() => setKeepId(m.id)} />
              {m.name}
            </label>
            <span className="text-neutral-dark/60">{m.email || '—'}</span>
            <span className="text-neutral-dark/60">{m.phone || '—'}</span>
            <span className="text-neutral-dark/40 text-xs">
              zadáno {fmt(m.created_at)} · nabídek {m.quotes}
              {m.realized_at ? ` · realizace ${fmt(m.realized_at)}` : ''}
            </span>
            {m.id === keepId ? (
              <span className="ml-auto text-[10px] font-black uppercase tracking-widest text-primary">Hlavní</span>
            ) : (
              <ActionForm action={mergeAction} className="ml-auto">
                <input type="hidden" name="keep_id" value={keepId} />
                <input type="hidden" name="dup_id" value={m.id} />
                <button type="submit" className="text-xs font-black uppercase tracking-widest px-3 py-2 rounded-lg bg-neutral-dark text-white hover:bg-neutral-dark/80">
                  Sloučit do hlavního
                </button>
              </ActionForm>
            )}
          </li>
        ))}
      </ul>
      <ActionForm action={distinctAction}>
        {group.members.map((member) => <input key={member.id} type="hidden" name="customer_id" value={member.id} />)}
        <button type="submit" className="min-h-11 px-3 text-sm font-bold text-neutral-dark underline underline-offset-4">Nejsou duplicita</button>
      </ActionForm>
    </div>
  );
}

export default function DuplicatesPanel({ groups, mergeAction, distinctAction }: { groups: DuplicateGroup[]; mergeAction: Action; distinctAction: Action }) {
  const [open, setOpen] = useState(false);
  if (groups.length === 0) return null;
  return (
    <section className="bg-white rounded-3xl shadow-sm border border-neutral-dark/5 p-6 space-y-4">
      <button type="button" onClick={() => setOpen((v) => !v)} className="flex w-full items-center justify-between text-left">
        <h2 className="text-sm font-black uppercase italic text-neutral-dark">
          Možné duplicity <span className="text-neutral-dark/30">({groups.length})</span>
        </h2>
        <span className="text-xs font-bold text-neutral-dark/50">{open ? 'Skrýt' : 'Zobrazit'}</span>
      </button>
      {open && (
        <>
          <p className="text-sm text-neutral-dark/60">
            Vyberte hlavní záznam a ostatní do něj slučte. Nic se nemaže: nabídky, zakázky a e-maily přejdou na hlavní
            kontakt, chybějící údaje se doplní a další e-mail či telefon si kontakt zapamatuje.
          </p>
          <div className="space-y-3">
            {groups.map((g) => (
              <Group key={g.primaryId} group={g} mergeAction={mergeAction} distinctAction={distinctAction} />
            ))}
          </div>
        </>
      )}
    </section>
  );
}
