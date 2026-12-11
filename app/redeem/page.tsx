'use client';

/**
 * 手動兌獎頁（PDA 故障或條碼掃不到時的備援）
 * - 下拉選擇獎項
 * - 兩種輸入方式：
 *   快速輸入：只輸入工號，從摸彩券名單（raffle_ticket）帶出該員的條碼內容後寫入
 *   完整條碼：自行輸入整串條碼「工號/姓名/廠別」（也可用 USB 掃描槍掃入）
 * - 寫入規則與 PDA 相同：同一人只能得獎一次、不可超過獎項名額
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';

interface Award {
  id: string;
  award: string;
  num: number;
}

interface Winner {
  id: number;
  award_id: string;
  award: string;
  emp_id: string;
  emp_cname: string | null;
  emp_factory: string | null;
  won_at: string;
}

type Message = { type: 'success' | 'error'; text: string } | null;
type InputMode = 'quick' | 'full';

const MODES: { id: InputMode; label: string; hint: string; placeholder: string }[] = [
  { id: 'quick', label: '快速輸入', hint: '只輸入工號，自動從摸彩券名單帶出條碼', placeholder: '例：A00000708' },
  { id: 'full', label: '完整條碼', hint: '輸入整串條碼：工號/姓名/廠別', placeholder: '例：A00000708/洪景峰/林園廠' },
];

export default function RedeemPage() {
  const [awards, setAwards] = useState<Award[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [awardId, setAwardId] = useState('');
  const [winners, setWinners] = useState<Winner[]>([]);
  const [mode, setMode] = useState<InputMode>('quick');
  const [input, setInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<Message>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const focusInput = () => setTimeout(() => inputRef.current?.focus(), 0);

  const loadAll = useCallback(async () => {
    const [awardRes, winnerRes] = await Promise.all([
      fetch('/api/awards', { cache: 'no-store' }).then(r => r.json()),
      fetch('/api/winners', { cache: 'no-store' }).then(r => r.json()),
    ]);
    const all: Winner[] = winnerRes.data || [];
    const c: Record<string, number> = {};
    all.forEach(w => (c[w.award_id] = (c[w.award_id] || 0) + 1));
    setAwards(awardRes.data || []);
    setCounts(c);
    return all;
  }, []);

  const refresh = useCallback(
    async (id = awardId) => {
      try {
        const all = await loadAll();
        setWinners(id ? all.filter(w => w.award_id === id) : []);
      } catch {
        setMessage({ type: 'error', text: '無法載入資料，請檢查網路連線' });
      } finally {
        setLoading(false);
      }
    },
    [awardId, loadAll]
  );

  useEffect(() => {
    refresh('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const currentAward = awards.find(a => a.id === awardId);
  const used = awardId ? counts[awardId] || 0 : 0;
  const isFull = !!currentAward && used >= currentAward.num;

  /**
   * 將輸入轉成條碼（工號/姓名/廠別）
   * 快速輸入：以工號查摸彩券名單，取其 qrcode 內容
   */
  const resolveBarcode = async (raw: string): Promise<string | null> => {
    if (mode === 'full') return raw;
    const res = await fetch(`/api/tickets?emp_id=${encodeURIComponent(raw)}`, { cache: 'no-store' });
    if (res.status === 404) {
      setMessage({ type: 'error', text: `摸彩券名單查無工號：${raw}` });
      return null;
    }
    if (!res.ok) throw new Error(`查詢摸彩券失敗（HTTP ${res.status}）`);
    const json = await res.json();
    return json.data.qrcode as string;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || !currentAward) return;
    const raw = input.trim();
    if (!raw) return;

    setSubmitting(true);
    setMessage(null);
    try {
      const barcode = await resolveBarcode(raw);
      if (!barcode) return;
      const parts = barcode.split('/').map(p => p.trim());
      const [id, name, factory] = parts;
      if (parts.length !== 3 || !id || !name) {
        setMessage({ type: 'error', text: `條碼格式錯誤，應為「工號/姓名/廠別」：${barcode}` });
        return;
      }

      // 送出前再確認一次名額（其他 PDA 可能同時在輸入）
      const latest = await fetch(`/api/winners?award_id=${currentAward.id}`, { cache: 'no-store' }).then(r => r.json());
      if ((latest.data?.length || 0) >= currentAward.num) {
        setMessage({ type: 'error', text: `「${currentAward.award}」名額已滿` });
        await refresh();
        return;
      }

      const res = await fetch('/api/winners', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          award_id: currentAward.id,
          award: currentAward.award,
          emp_id: id,
          emp_cname: name,
          emp_ename: '',
          emp_factory: factory,
        }),
      });

      if (res.status === 409) {
        const dup = await fetch(`/api/winners?emp_id=${encodeURIComponent(id)}`).then(r => r.json());
        const where = dup.data?.[0]?.award;
        setMessage({ type: 'error', text: `重複得獎：${name}（${id}）已在${where ? `「${where}」` : '其他獎項'}得獎` });
        return;
      }
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || `HTTP ${res.status}`);
      }

      setMessage({ type: 'success', text: `已登記：${barcode} → ${currentAward.award}` });
      setInput('');
      refresh(); // 不等待，讓下一筆可以馬上輸入
    } catch (err) {
      setMessage({ type: 'error', text: `登記失敗：${(err as Error).message}` });
    } finally {
      setSubmitting(false);
      focusInput();
    }
  };

  const handleDelete = async (w: Winner) => {
    if (!confirm(`確定要刪除 ${w.emp_cname || w.emp_id}（${w.emp_id}）嗎？`)) return;
    const res = await fetch(`/api/winners/${w.id}`, { method: 'DELETE' });
    if (!res.ok) {
      setMessage({ type: 'error', text: '刪除失敗，請稍後再試' });
      return;
    }
    setMessage({ type: 'success', text: `已刪除 ${w.emp_cname || w.emp_id}` });
    await refresh();
  };

  return (
    <div className="min-h-screen bg-gray-100 text-gray-800">
      <div className="mx-auto max-w-2xl p-4 sm:p-8 space-y-4">
        <header>
          <h1 className="text-2xl font-bold">手動兌獎</h1>
          <p className="text-sm text-gray-500">PDA 故障或條碼掃不到時使用，資料與 PDA 同步寫入</p>
        </header>

        <form onSubmit={handleSubmit} className="bg-white rounded-xl shadow p-5 space-y-4">
          <label className="block">
            <span className="text-sm font-semibold">獎項</span>
            <select
              className="mt-1 w-full rounded-lg border border-gray-300 p-3 text-base bg-white"
              value={awardId}
              disabled={loading}
              onChange={e => {
                setAwardId(e.target.value);
                setMessage(null);
                setWinners([]);
                refresh(e.target.value);
                focusInput();
              }}
            >
              <option value="">{loading ? '載入中...' : '請選擇獎項'}</option>
              {awards.map(a => {
                const n = counts[a.id] || 0;
                return (
                  <option key={a.id} value={a.id}>
                    {a.award}（{n}/{a.num}）{n >= a.num ? ' 已滿' : ''}
                  </option>
                );
              })}
            </select>
          </label>

          {currentAward && (
            <>
              <div className="flex items-center justify-between text-sm">
                <span className="text-gray-500">名額</span>
                <span className={isFull ? 'font-bold text-red-600' : 'font-bold text-green-700'}>
                  {used}/{currentAward.num}
                  {isFull ? '（已滿）' : `（剩 ${currentAward.num - used}）`}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-1 rounded-lg bg-gray-100 p-1">
                {MODES.map(m => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      setMode(m.id);
                      setInput('');
                      setMessage(null);
                      focusInput();
                    }}
                    className={`rounded-md py-2 text-sm font-semibold ${
                      mode === m.id ? 'bg-white shadow text-gray-900' : 'text-gray-500 hover:text-gray-700'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              <label className="block">
                <span className="text-sm font-semibold">{mode === 'quick' ? '工號' : '條碼內容'}</span>
                <span className="ml-2 text-xs text-gray-500">{MODES.find(m => m.id === mode)!.hint}</span>
                <input
                  ref={inputRef}
                  className="mt-1 w-full rounded-lg border border-gray-300 p-3 text-base font-mono"
                  placeholder={MODES.find(m => m.id === mode)!.placeholder}
                  value={input}
                  onChange={e => setInput(e.target.value)}
                  disabled={isFull}
                  autoComplete="off"
                  autoFocus
                />
              </label>

              <button
                type="submit"
                disabled={submitting || isFull || !input.trim()}
                className="w-full rounded-lg bg-gray-900 py-3 text-base font-semibold text-white hover:bg-gray-700 disabled:bg-gray-400"
              >
                {submitting ? '登記中...' : isFull ? '名額已滿' : '登記得獎'}
              </button>
            </>
          )}

          {message && (
            <div
              className={`rounded-lg p-3 text-sm font-medium ${
                message.type === 'success' ? 'bg-green-50 text-green-800' : 'bg-red-50 text-red-700'
              }`}
            >
              {message.text}
            </div>
          )}
        </form>

        {currentAward && (
          <section className="bg-white rounded-xl shadow p-5">
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-semibold">「{currentAward.award}」得獎者</h2>
              <button onClick={() => refresh()} className="text-sm text-blue-600 hover:underline">
                重新整理
              </button>
            </div>
            {winners.length === 0 ? (
              <p className="text-sm text-gray-400 py-4 text-center">尚無得獎者</p>
            ) : (
              <ul className="divide-y">
                {winners.map((w, i) => (
                  <li key={w.id} className="flex items-center justify-between py-2 text-sm">
                    <span>
                      <span className="text-gray-400 mr-2">{winners.length - i}.</span>
                      {w.emp_cname || '—'}（<span className="font-mono">{w.emp_id}</span>）· {w.emp_factory || '未指定'}
                    </span>
                    <button onClick={() => handleDelete(w)} className="text-red-600 hover:underline shrink-0 ml-3">
                      刪除
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
