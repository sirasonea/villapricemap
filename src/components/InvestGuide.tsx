"use client";

import type { ReactNode } from "react";
import { formatDate, formatPrice } from "@/lib/format";
import {
  ACQ_CASES, ACQ_PRICE, APT_POINTS, AS_OF, FITS, REGULATED, RENTAL, RENTAL_NOTE, RULES, SOURCES, SUMMARY, SURCHARGE,
  SURCHARGE_NOTE, TAXES, TO_CHECK, TREND, TREND_NOTES, VILLA_POINTS, type Edge, type Point, type Row,
} from "@/lib/guide/content";

const SECTIONS = [
  { id: "g-summary", label: "한눈에" },
  { id: "g-value", label: "투자가치" },
  { id: "g-rules", label: "규제·대출" },
  { id: "g-tax", label: "세금" },
  { id: "g-fit", label: "상황별" },
  { id: "g-check", label: "확인·출처" },
];

/** 투자 비교 탭: 빌라와 아파트를 투자가치, 규제, 세금으로 비교한 설명. 내용은 src/lib/guide/content.ts. */
export default function InvestGuide() {
  return (
    <div className="h-full overflow-y-auto bg-ink-50">
      <div className="mx-auto max-w-4xl px-4 pb-16 pt-6 sm:px-6">
        <h1 className="text-xl font-bold text-ink-900 sm:text-2xl">빌라와 아파트, 투자자라면 무엇이 다를까</h1>
        <p className="mt-2 text-sm leading-6 text-ink-600">
          {formatDate(AS_OF)} 기준입니다. 2026년 12월 22일 공포된 개정 세법을 반영했습니다. 일반적인 설명이며 투자나 세무 자문이 아닙니다.
          계약하기 전에 세무사와 관할 구청에 확인하세요.
        </p>

        <nav aria-label="목차" className="sticky top-0 z-10 -mx-4 mt-4 flex gap-1 overflow-x-auto bg-ink-50 px-4 py-3 sm:mx-0 sm:px-0">
          {SECTIONS.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => document.getElementById(s.id)?.scrollIntoView({ behavior: "smooth" })}
              className="shrink-0 rounded-full border-2 border-ink-700 bg-white px-3 py-1 text-sm font-bold text-ink-700 hover:bg-ink-100"
            >
              {s.label}
            </button>
          ))}
        </nav>

        <Section id="g-summary" title="한눈에 비교">
          <p className="mb-4 text-sm leading-6 text-ink-700">
            빌라는 적은 돈으로 땅과 재개발 가능성을 사는 투자이고, 아파트는 큰돈으로 팔기 쉬운 자산을 사는 투자입니다. 세율표는 둘이 같습니다.
            차이는 일부 특례와 규제에서 나옵니다.
          </p>
          <CompareTable rows={SUMMARY} />
        </Section>

        <Section id="g-value" title="투자가치">
          <Trend />
          <div className="mt-8 grid gap-8 sm:grid-cols-2">
            <Points color="bg-coral-400" title="빌라를 볼 때" points={VILLA_POINTS} />
            <Points color="bg-teal-400" title="아파트를 볼 때" points={APT_POINTS} />
          </div>
        </Section>

        <Section id="g-rules" title="규제와 대출">
          <p className="mb-1 text-sm leading-6 text-ink-700"><b>규제지역(조정대상지역·투기과열지구):</b> {REGULATED.areas}</p>
          <p className="mb-4 text-sm leading-6 text-ink-700">{REGULATED.notAreas}</p>
          <CompareTable rows={RULES} />
        </Section>

        <Section id="g-tax" title="세금">
          <div className="space-y-10">
            {TAXES.map((t) => (
              <div key={t.id}>
                <h3 className="font-bold text-ink-900">{t.title}</h3>
                <p className="mt-1 text-sm leading-6 text-ink-700">{t.lead}</p>
                <dl className="mt-3 divide-y divide-ink-100 border-y border-ink-200 text-sm">
                  {t.rows.map((r) => (
                    <div key={r.label} className="gap-4 py-2.5 sm:flex">
                      <dt className="shrink-0 font-medium text-ink-900 sm:w-44">{r.label}</dt>
                      <dd className="leading-6 text-ink-700">{r.text}</dd>
                    </div>
                  ))}
                </dl>
                {t.id === "buy" && <AcqTable />}
                {t.id === "sell" && <SurchargeTable />}
                <p className="mt-3 rounded-2xl bg-sun-400 p-4 text-sm leading-6 text-ink-900"><b>빌라에서 다른 점.</b> {t.difference}</p>
              </div>
            ))}
            <div>
              <h3 className="mb-3 font-bold text-ink-900">임대로 등록할 때</h3>
              <CompareTable rows={RENTAL} />
              <p className="mt-3 text-sm leading-6 text-ink-700">{RENTAL_NOTE}</p>
            </div>
          </div>
        </Section>

        <Section id="g-fit" title="상황별로 보면">
          <dl className="divide-y divide-ink-100 border-y border-ink-200 text-sm">
            {FITS.map((f) => (
              <div key={f.who} className="gap-4 py-3 sm:flex">
                <dt className="shrink-0 font-medium text-ink-900 sm:w-44">{f.who}</dt>
                <dd className="leading-6 text-ink-700">{f.view}</dd>
              </div>
            ))}
          </dl>
        </Section>

        <Section id="g-check" title="확인이 필요한 것">
          <p className="mb-2 text-sm text-ink-700">자료가 서로 다르거나 원문을 확인하지 못한 항목입니다.</p>
          <ul className="list-disc space-y-2 pl-5 text-sm leading-6 text-ink-700">
            {TO_CHECK.map((t) => <li key={t}>{t}</li>)}
          </ul>
          <h3 className="mb-2 mt-8 font-bold text-ink-900">출처</h3>
          <p className="mb-2 text-sm leading-6 text-ink-700">
            언론과 세무 전문 사이트를 비교해 정리했습니다. 법령 원문은{" "}
            <a href="https://www.law.go.kr" target="_blank" rel="noopener noreferrer" className="text-teal-700 underline">국가법령정보센터</a>에서 볼 수 있습니다.
          </p>
          <ul className="space-y-1 text-sm leading-6">
            {SOURCES.map((s) => (
              <li key={s.url}>
                <span className="text-ink-500">{s.topic}: </span>
                <a href={s.url} target="_blank" rel="noopener noreferrer" className="text-teal-700 underline">{s.name}</a>
              </li>
            ))}
          </ul>
        </Section>
      </div>
    </div>
  );
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="card mt-5 scroll-mt-16 p-4 sm:p-6">
      <h2 className="mb-3 text-lg font-bold text-ink-900">{title}</h2>
      {children}
    </section>
  );
}

/** 빌라/아파트 두 칸 비교표. 휴대폰에서는 항목마다 위아래로 쌓인다. 유리한 쪽은 색과 글자로 함께 표시한다. */
function CompareTable({ rows }: { rows: Row[] }) {
  const cell = (side: Exclude<Edge, "even">, r: Row) => (
    <td className={`block px-3 py-2 align-top leading-6 sm:table-cell ${r.edge === side ? "bg-mint-50 text-ink-900" : "text-ink-700"}`}>
      <span className="mr-1.5 font-medium text-ink-500 sm:hidden">{side === "villa" ? "빌라" : "아파트"}</span>
      {r[side]}
      {r.edge === side && <span className="ml-1.5 whitespace-nowrap text-xs font-semibold text-mint-700">유리</span>}
    </td>
  );
  return (
    <table className="block w-full border-y border-ink-200 text-sm sm:table sm:table-fixed">
      <thead className="hidden sm:table-header-group">
        <tr className="border-b border-ink-200 text-left text-ink-500">
          <th className="w-40 px-3 py-2 font-medium">항목</th>
          <th className="px-3 py-2 font-medium">빌라</th>
          <th className="px-3 py-2 font-medium">아파트</th>
        </tr>
      </thead>
      <tbody className="block divide-y divide-ink-200 sm:table-row-group sm:divide-ink-100">
        {rows.map((r) => (
          <tr key={r.item} className="block py-2 sm:table-row sm:py-0">
            <th scope="row" className="block px-3 py-1.5 text-left align-top font-semibold text-ink-900 sm:table-cell sm:py-2 sm:font-medium sm:leading-6">{r.item}</th>
            {cell("villa", r)}
            {cell("apt", r)}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Trend() {
  const max = Math.max(...TREND.flatMap((t) => [t.villa, t.apt]));
  const bar = (name: string, v: number, color: string) => (
    <div className="flex items-center gap-2">
      <span className="w-12 shrink-0 text-xs text-ink-600">{name}</span>
      <div className="h-4 flex-1"><div className={`h-full rounded-r ${color}`} style={{ width: `${(v / max) * 100}%` }} /></div>
      <span className="w-12 shrink-0 text-right text-xs font-medium tabular-nums text-ink-900">{v.toFixed(2)}%</span>
    </div>
  );
  return (
    <div>
      <h3 className="font-bold text-ink-900">최근에는 서울 빌라가 더 빨리 올랐습니다</h3>
      <p className="mt-1 text-xs text-ink-500">2026년 서울 매매가격, 전달 대비 상승률 (한국부동산원)</p>
      <div className="mt-3 space-y-3">
        {TREND.map((t) => (
          <div key={t.label} className="flex items-center gap-3">
            <span className="w-9 shrink-0 text-sm text-ink-700">{t.label}</span>
            <div className="flex-1 space-y-1">
              {bar("빌라", t.villa, "bg-coral-400")}
              {bar("아파트", t.apt, "bg-teal-400")}
            </div>
          </div>
        ))}
      </div>
      <ul className="mt-4 list-disc space-y-1 pl-5 text-sm leading-6 text-ink-700">
        {TREND_NOTES.map((n) => <li key={n}>{n}</li>)}
      </ul>
    </div>
  );
}

function Points({ title, points, color }: { title: string; points: Point[]; color: string }) {
  return (
    <div>
      <h3 className={`rounded-xl px-4 py-2 font-bold text-ink-900 ${color}`}>{title}</h3>
      <dl className="mt-3 space-y-4 text-sm">
        {points.map((p) => (
          <div key={p.title}>
            <dt className="font-medium text-ink-900">{p.title}</dt>
            <dd className="mt-0.5 leading-6 text-ink-700">{p.body}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

const numTable = "mt-4 w-full text-sm tabular-nums [&_td]:py-2 [&_th]:py-2 [&_th]:font-medium [&_tr]:border-b [&_tr]:border-ink-100";

function AcqTable() {
  return (
    <table className={numTable}>
      <caption className="pb-1 text-left text-xs text-ink-500">5억원, 전용 85㎡ 이하 집을 살 때 (취득세 + 지방교육세, 빌라와 아파트 같음)</caption>
      <thead className="text-ink-500"><tr><th className="text-left">사는 사람</th><th className="text-right">세율</th><th className="text-right">세금</th></tr></thead>
      <tbody>
        {ACQ_CASES.map((c) => (
          <tr key={c.who}>
            <td className="text-ink-900">{c.who}</td>
            <td className="text-right text-ink-700">{c.rate}%</td>
            <td className="text-right font-medium text-ink-900">{formatPrice(Math.round((ACQ_PRICE * c.rate) / 100))}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function SurchargeTable() {
  return (
    <>
      <table className={numTable}>
        <caption className="pb-1 text-left text-xs text-ink-500">규제지역 집을 팔 때 기본세율(6~45%)에 더하는 세율. 이때는 장기보유공제도 없습니다</caption>
        <thead className="text-ink-500"><tr><th className="text-left">파는 해</th><th className="text-right">2주택</th><th className="text-right">3주택 이상</th></tr></thead>
        <tbody>
          {SURCHARGE.map((s) => (
            <tr key={s.year}>
              <td className="text-ink-900">{s.year}</td>
              <td className="text-right text-ink-900">+{s.two}%p</td>
              <td className="text-right text-ink-900">+{s.three}%p</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-xs leading-5 text-ink-600">{SURCHARGE_NOTE}</p>
    </>
  );
}
