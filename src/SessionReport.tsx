import { useState } from "react";
import type { SessionSummary } from "./lib/firebase";
import { sessionReportRows } from "./lib/sessionReport";

export function SessionReportButton({ session, label = "Imprimir ou salvar PDF" }: {
  session: SessionSummary;
  label?: string;
}) {
  const [error, setError] = useState("");
  const open = () => {
    const tab = window.open("", "_blank");
    if (!tab) {
      setError("O navegador bloqueou a aba. Permita pop-ups deste site e tente novamente.");
      return;
    }
    setError("");
    tab.opener = null;
    const doc = tab.document;
    doc.documentElement.lang = "pt-BR";
    doc.title = "Sutura Guiada | Relatório de treino";
    const element = <T extends keyof HTMLElementTagNameMap>(tag: T, content = "") => {
      const node = doc.createElement(tag);
      node.textContent = content;
      return node;
    };
    const viewport = element("meta");
    viewport.name = "viewport";
    viewport.content = "width=device-width, initial-scale=1";
    const style = element("style", `
      body{font:16px/1.5 system-ui,sans-serif;color:#111827;margin:2rem auto;padding:0 1rem;max-width:42rem}
      h1{font-size:1.7rem;line-height:1.2} .lead{color:#374151}
      dl{margin:1.5rem 0} dl div{display:grid;grid-template-columns:minmax(0,1.3fr) minmax(0,1fr);gap:1rem;border-top:1px solid #d1d5db;padding:.45rem 0;break-inside:avoid}
      dt{font-weight:650}dd{margin:0;overflow-wrap:anywhere}
      button{font:inherit;min-height:44px;padding:.4rem .8rem;border-radius:.35rem;border:1px solid #374151;background:white;color:#111827;cursor:pointer}
      @media print{button,.print-help{display:none}body{margin:0}}
    `);
    doc.head.append(viewport, style);
    const main = element("main");
    const title = element("h1", "Relatório de treino · Sutura Guiada");
    const notice = element("p", "Simulação educacional. As medidas são estimativas do treino e não certificam competência nem têm valor diagnóstico.");
    notice.className = "lead";
    const list = element("dl");
    for (const [key, value] of sessionReportRows(session)) {
      const row = element("div");
      row.append(element("dt", key), element("dd", value));
      list.append(row);
    }
    const print = element("button", "Imprimir / salvar PDF");
    print.onclick = () => tab.print();
    const help = element("p", "No menu de impressão, selecione Salvar como PDF se disponível.");
    help.className = "print-help";
    main.append(title, notice, list, print, help);
    doc.body.replaceChildren(main);
    tab.focus();
  };
  return (
    <div className="report-export">
      <button type="button" className="button secondary" onClick={open}>{label}</button>
      {error && <p role="status">{error}</p>}
    </div>
  );
}
