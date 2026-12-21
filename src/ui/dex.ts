// Dreambook (formerly Critter-Dex): a collection screen over all species, showing caught / seen / unknown.
import { SPECIES } from "../game/critters";
import { elementLabel } from "../game/dream";
import { spriteUrl } from "../game/customSpecies";
import { buildDexRows, sortDexRows, type DexSortDir, type DexSortKey } from "./dexTable";

/**
 * Cursor-tracked holo-foil shimmer for `.holo` cards inside `scope`.
 * Sets CSS custom props (--mx/--my for the shimmer hotspot, --rx/--ry for tilt).
 * One delegated pointer listener per scope (simeydotme pokemon-cards technique).
 */
export function attachHolo(scope: HTMLElement, selector = ".holo") {
  const TILT = 9; // max degrees
  scope.addEventListener("pointermove", (e) => {
    const card = (e.target as HTMLElement).closest<HTMLElement>(selector);
    if (!card || !scope.contains(card)) return;
    const r = card.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width; // 0..1
    const py = (e.clientY - r.top) / r.height; // 0..1
    card.style.setProperty("--mx", `${(px * 100).toFixed(1)}%`);
    card.style.setProperty("--my", `${(py * 100).toFixed(1)}%`);
    card.style.setProperty("--rx", `${((px - 0.5) * 2 * TILT).toFixed(2)}deg`);
    card.style.setProperty("--ry", `${((0.5 - py) * 2 * TILT).toFixed(2)}deg`);
  });
  scope.addEventListener("pointerout", (e) => {
    const card = (e.target as HTMLElement).closest<HTMLElement>(selector);
    if (!card) return;
    card.style.setProperty("--rx", "0deg");
    card.style.setProperty("--ry", "0deg");
  });
}

// Display order: base trio, their evolutions, then the extra wilds.
const DEX_ORDER = [
  "emberpup",
  "emberwulf",
  "tadmite",
  "torretoad",
  "leaflet",
  "thornmaw",
  "mothbit",
  "cindershrew",
  "brinefin",
  "scorchick",
  "pyrewing",
  "ripplet",
  "coralux",
  "sproutle",
  "bramblor",
];

export function openDex(seen: Set<string>, caught: Set<string>) {
  if (document.querySelector(".dex")) return;
  // Append any owned species not in the static order (i.e. summoned custom critters).
  const extras = [...caught, ...seen].filter((id) => !DEX_ORDER.includes(id) && SPECIES[id]);
  const order = [...DEX_ORDER, ...new Set(extras)];
  const total = order.length;
  const root = document.createElement("div");
  root.className = "dex";
  root.innerHTML = `
    <div class="dex-panel">
      <div class="dex-head">
        <h2>Dreambook</h2>
        <span class="dex-count">${caught.size} / ${total} caught</span>
        <button class="dex-close" aria-label="Close">✕</button>
      </div>
      <p class="dex-sub">Every dreamling the Wellspring has dreamed. New pages begin in the tall grass.</p>
      <div class="dex-tools">
        <label>Find a dreamling<input class="dex-search" type="search" placeholder="Search discovered dreamlings" autocomplete="off"></label>
        <label>Collection<select class="dex-state"><option value="all">All discoveries</option><option value="caught">Befriended</option><option value="seen">Seen, not befriended</option><option value="unknown">Undiscovered</option></select></label>
        <label>Type<select class="dex-element"><option value="all">All types</option><option value="Ember">Dawn</option><option value="Leaf">Dusk</option><option value="Aqua">Deep</option></select></label>
      </div>
      <div class="dex-views" role="group" aria-label="Collection view">
        <button type="button" class="dex-view" data-view="grid" aria-pressed="true">Grid</button>
        <button type="button" class="dex-view" data-view="table" aria-pressed="false">Table</button>
      </div>
      <p class="dex-results" role="status"></p>
      <div class="dex-grid"></div>
      <div class="dex-table-wrap" hidden></div>
      <div class="dex-empty" hidden><h3>No field notes found</h3><p>Try another name or clear your filters. Undiscovered critters stay a mystery until you meet them.</p><button class="io-btn dex-reset">Clear filters</button></div>
      <div class="dex-hint">Catch wild critters in the tall grass to fill your Dex.</div>
    </div>`;
  document.body.appendChild(root);
  const search = root.querySelector<HTMLInputElement>(".dex-search")!;
  const stateFilter = root.querySelector<HTMLSelectElement>(".dex-state")!;
  const elementFilter = root.querySelector<HTMLSelectElement>(".dex-element")!;
  const grid = root.querySelector<HTMLElement>(".dex-grid")!;
  const tableWrap = root.querySelector<HTMLElement>(".dex-table-wrap")!;
  const viewButtons = [...root.querySelectorAll<HTMLButtonElement>(".dex-view")];
  let view: "grid" | "table" = "grid";
  let sortKey: DexSortKey = "no";
  let sortDir: DexSortDir = "asc";
  const COLUMNS: { key: DexSortKey; label: string }[] = [
    { key: "no", label: "No." }, { key: "name", label: "Name" }, { key: "element", label: "Type" },
    { key: "hp", label: "HP" }, { key: "atk", label: "ATK" }, { key: "def", label: "DEF" },
  ];
  const renderTable = (ids: string[]): void => {
    const keep = new Set(ids);
    const data = sortDexRows(buildDexRows(order, seen, caught).filter((r) => keep.has(r.id)), sortKey, sortDir);
    const head = COLUMNS.map((c) => {
      const active = c.key === sortKey;
      return `<th scope="col" aria-sort="${active ? (sortDir === "asc" ? "ascending" : "descending") : "none"}"><button type="button" class="dex-sort" data-key="${c.key}">${c.label}<span aria-hidden="true">${active ? (sortDir === "asc" ? " \u25B2" : " \u25BC") : ""}</span></button></th>`;
    }).join("") + `<th scope="col">Status</th>`;
    const cell = (v: string | number | null): string => (v === null ? `<span aria-hidden="true">?</span><span class="sr-only">Unknown</span>` : String(v));
    const body = data.map((r) => `<tr class="dex-row ${r.state}">
      <th scope="row">${String(r.no).padStart(3, "0")}</th>
      <td>${r.name === null ? "Undiscovered" : r.name}</td>
      <td>${cell(r.element ? elementLabel(r.element) : null)}</td><td>${cell(r.hp)}</td><td>${cell(r.atk)}</td><td>${cell(r.def)}</td>
      <td>${r.state === "caught" ? "Caught" : r.state === "seen" ? "Seen" : "Unknown"}</td></tr>`).join("");
    tableWrap.innerHTML = `<table class="dex-table"><caption class="sr-only">Dreambook pages. Sort with the column header buttons.</caption><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
  };
  const renderGrid = (): void => {
    const query = search.value.trim().toLowerCase();
    const filtered = order.filter((id) => {
      const isCaught = caught.has(id);
      const isSeen = seen.has(id) || isCaught;
      const state = isCaught ? "caught" : isSeen ? "seen" : "unknown";
      return (stateFilter.value === "all" || stateFilter.value === state)
        && (elementFilter.value === "all" || (isCaught && SPECIES[id].element === elementFilter.value))
        && (!query || (isSeen && SPECIES[id].name.toLowerCase().includes(query)));
    });
    grid.innerHTML = filtered.map((id) => {
      const species = SPECIES[id];
      const isCaught = caught.has(id);
      const isSeen = seen.has(id) || isCaught;
      const state = isCaught ? "caught" : isSeen ? "seen" : "unknown";
      const evolution = isCaught && species.evolvesTo ? `<div class="dex-evolution">Evolves at Lv ${species.evolvesAt}</div>` : "";
      return `<article class="dex-cell ${state}${isCaught ? " holo" : ""}" style="--c:${species.color}">
        <span class="dex-index">NO. ${String(order.indexOf(id) + 1).padStart(3, "0")} <span>${isCaught ? "Befriended" : isSeen ? "Seen" : "Unknown"}</span></span>
        ${isSeen ? `<img src="${spriteUrl(id)}" alt="" width="110" height="110" loading="lazy">` : `<div class="dex-q" aria-hidden="true">?</div>`}
        <h3 class="dex-name">${isSeen ? species.name : "Undiscovered"}</h3>
        <div class="dex-el">${isCaught ? elementLabel(species.element) : isSeen ? "Glimpsed in the Vale" : "A new friend awaits"}</div>
        ${isCaught ? `<div class="dex-stats">HP ${species.baseHp} · ATK ${species.baseAtk} · DEF ${species.baseDef}</div>` : ""}${evolution}
      </article>`;
    }).join("");
    renderTable(filtered);
    grid.hidden = view !== "grid";
    tableWrap.hidden = view !== "table";
    root.querySelector(".dex-results")!.textContent = `${filtered.length} of ${total} field notes · Element filters show caught critters.`;
    (root.querySelector(".dex-empty") as HTMLElement).hidden = filtered.length > 0;
  };
  viewButtons.forEach((b) => b.addEventListener("click", (): void => {
    view = b.dataset.view === "table" ? "table" : "grid";
    viewButtons.forEach((o) => o.setAttribute("aria-pressed", String(o === b)));
    renderGrid();
  }));
  tableWrap.addEventListener("click", (e): void => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>(".dex-sort");
    if (!btn) return;
    const key = btn.dataset.key as DexSortKey;
    sortDir = key === sortKey && sortDir === "asc" ? "desc" : "asc";
    sortKey = key;
    renderGrid();
    tableWrap.querySelector<HTMLButtonElement>(`.dex-sort[data-key="${key}"]`)?.focus();
  });
  search.addEventListener("input", renderGrid);
  stateFilter.addEventListener("change", renderGrid);
  elementFilter.addEventListener("change", renderGrid);
  root.querySelector(".dex-reset")!.addEventListener("click", (): void => {
    search.value = ""; stateFilter.value = "all"; elementFilter.value = "all"; renderGrid(); search.focus();
  });
  attachHolo(grid);
  renderGrid();

  const close = () => {
    root.remove();
    window.removeEventListener("keydown", onKey);
  };
  const onKey = (e: KeyboardEvent) => {
    const typing = e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement;
    if (e.key === "Escape" || (!typing && e.key.toLowerCase() === "x")) close();
  };
  root.querySelector(".dex-close")!.addEventListener("click", close);
  root.addEventListener("click", (e) => {
    if (e.target === root) close(); // click backdrop
  });
  window.addEventListener("keydown", onKey);
}
