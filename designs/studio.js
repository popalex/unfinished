const images = [
  {
    name: "Lakeside",
    desc: "Red cabin on a sunny bluff above a turquoise alpine lake",
  },
  {
    name: "Wildflowers",
    desc: "A-frame with purple lupines under a peach moon",
  },
  {
    name: "First snow",
    desc: "Snowy red cabin and a glowing window at sunset",
  },
  {
    name: "Blue hour",
    desc: "A full moon reflected in the lake by a red cabin",
  },
];
const studies = [
  [
    "lightbox",
    "Lightbox",
    "Flip through a filmstrip without losing the large preview.",
    3,
  ],
  [
    "notes",
    "Field notes",
    "Pick up a print from a notebook and write a change in the margin.",
    1,
  ],
  [
    "tree",
    "Branches",
    "Trace an idea back to its prompt and try another direction.",
    2,
  ],
  [
    "proof",
    "Split view",
    "Drag a divider across the art to compare two versions.",
    2,
  ],
  [
    "press",
    "Cover story",
    "Try the artwork on a magazine cover while you edit.",
    0,
  ],
  [
    "deck",
    "The deck",
    "Deal one picture at a time and flip it over to see the prompt.",
    1,
  ],
  [
    "recipe",
    "Palette",
    "Build a prompt from pieces and sample colors from each print.",
    0,
  ],
  [
    "orbit",
    "Viewfinder",
    "Move around a dial to find a mood, then frame the shot.",
    3,
  ],
  [
    "chat",
    "Chat",
    "Keep prompts, responses and image groups in one thread.",
    2,
  ],
  [
    "bench",
    "Workbench",
    "Keep settings at the left and browse results in a grid.",
    0,
  ],
];
const paths = {
  moon: "M20.5 14A9 9 0 0 1 10 3.5 9 9 0 1 0 20.5 14Z",
  sun: "M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0ZM12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5",
  grid: "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
  left: "M20 12H4m7-7-7 7 7 7",
  right: "M4 12h16m-7-7 7 7-7 7",
  close: "M5 5l14 14M19 5 5 19",
  save: "M14 4h6v6M20 4 10 14M10 5H4v15h15v-6",
  zoom: "M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5",
  up: "M12 20V4m-7 7 7-7 7 7",
  check: "M4 12l5 5L20 6",
  flip: "M4 11a8 8 0 0 1 14-5l2 3m0-5v5h-5M20 13a8 8 0 0 1-14 5l-2-3m0 5v-5h5",
};
const icon = (key) =>
  `<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${paths[key]}"/></svg>`;
const num = (n) => String(n).padStart(2, "0");
const file = (n) => `assets/cabin-${n + 1}.webp`;
const photo = (n) => `<img src="${file(n)}" alt="${images[n].desc}">`;
const link = (n) => `index.html?study=${studies[n][0]}`;
const main = document.querySelector("main");
const modal = document.querySelector("dialog");
const params = new URLSearchParams(location.search);
const views = ["chat", "lightbox", "recipe"];
const requestedStudy = params.get("study");
const index = studies.findIndex(
  ([key]) => key === (requestedStudy ?? views[0]),
);
const initialPrompt =
  "Draw four versions of a red cabin in the Alps. Give each one a different season or time of day. Make them feel like vintage travel prints.";
const edits = [
  "Give the cabin a blanket of snow. Keep the red door.",
  "Set the scene at midnight with a full moon.",
  "Bring back the wildflowers and the spring light.",
  "Warm up the sky and bring out the turquoise lake.",
];
let selected = studies[index]?.[3] ?? 0;
let original = 0;
const each = (render) => images.map((image, i) => render(i, image)).join("");
const current = () => `<span class="current">${images[selected].name}</span>`;
const activeImage = () =>
  `<span class="active-image">${photo(selected)}</span>`;
const label = () =>
  `<span class="source" aria-live="polite">Image ${selected + 1}</span>`;
const actions = () =>
  `<div class="actions"><button aria-label="Enlarge image" data-zoom>${icon("zoom")}</button><a aria-label="Open original in new tab" data-save target="_blank" rel="noopener" href="${file(selected)}">${icon("save")}</a></div>`;
const pick = (i, inside = photo(i)) =>
  `<button class="pick" data-pick="${i}" aria-label="Select image ${i + 1}, ${images[i].name}" aria-pressed="${i === selected}">${inside}</button>`;
const strip = () =>
  `<div class="strip">${each((i) => pick(i, photo(i) + `<small>${i + 1}</small>`))}</div>`;
const controls = () =>
  `<div class="turn"><button aria-label="Previous image" data-step="-1">${icon("left")}</button>${label()} of 4<button aria-label="Next image" data-step="1">${icon("right")}</button></div>`;
const composer = (text = "Preview edit") => `<form>
<label for="draft">${activeImage()} Editing ${label()}</label>
<textarea id="draft" rows="2" maxlength="500" aria-label="Edit prompt" required>${edits[selected]}</textarea>
<div class="send"><span>FLUX.2 Klein &nbsp; / &nbsp; 3:2</span><button type="submit">${text} ${icon("up")}</button></div>
</form>`;
const gallerySection = (start, end) =>
  studies
    .slice(start, end)
    .map(
      ([key, title, desc], i) => `
<a class="study" href="${link(i + start)}">
<div class="frame"><img src="previews/${key}.jpg" alt=""></div>
<h3><span>${num(i + start + 1)}</span>${title} ${icon("right")}</h3><p>${desc}</p>
</a>`,
    )
    .join("");
function gallery() {
  document.body.className = "gallery";
  main.innerHTML = `<header><div class="symbol" aria-hidden="true"></div>Imagegen <span>Design studies</span><a href="index.html">Workspace ${icon("right")}</a></header>
 <section class="intro"><h1>One idea,<br>ten ways to edit.</h1><p>Choose a workspace. Pick a cabin, change the prompt and preview an edit. All ten use the same four sample images and work offline.</p></section>
 <h2>Experiments <small>01 to 08</small></h2><section class="catalog">${gallerySection(0, 8)}</section>
 <h2>Familiar layouts <small>09 and 10</small></h2><section class="catalog">${gallerySection(8, 10)}</section>`;
}
const layouts = {
  lightbox:
    () => `<section class="screen"><div class="status">ROLL 01 <b>ALPINE CABINS</b> ${actions()}</div>
 <button class="cinema" aria-label="View print" data-zoom>${activeImage()}</button>
 <div class="transport">${controls()}${strip()}<strong>${current()}</strong></div></section>${composer()}`,
  notes:
    () => `<section class="paper"><div class="collection"><h1>Cabin studies</h1><p>Travel prints &nbsp; / &nbsp; The Alps</p><div class="prints">${each((i, item) => pick(i, photo(i) + `<span>${i + 1}. ${item.name}</span>`))}</div></div>
 <aside><div class="status">Sketchbook &nbsp; 12 / 16 ${actions()}</div><h2>Try this next</h2><p>Keep the cabin red in every season. I like how the windows glow against the blue.</p>${composer("Make a print")}</aside></section>`,
  tree: () => `<div class="status"><h1>Alpine cabins</h1> 1 prompt &nbsp; / &nbsp; 4 branches ${actions()}</div>
 <section class="branches"><article><small>ORIGINAL PROMPT</small><p>${initialPrompt}</p></article>
 <div class="nodes">${each((i, item) => pick(i, photo(i) + `<span>${num(i + 1)} &nbsp; ${item.name}</span>`))}</div>
 <aside><small>New branch</small>${activeImage()}${composer("Branch here")}</aside></section>`,
  proof:
    () => `<section class="compare"><div class="status"><h1>Season study</h1>${actions()}</div>
 <div class="split"><div class="base">${photo(original)}</div>${activeImage()}<div class="divider">↔</div><input type="range" min="0" max="100" value="50" aria-label="Reveal original"></div>
 <div class="ends"><span class="base-name">Lakeside</span>${current()}</div></section>
 <aside><small>Compare with</small>${strip()}<button data-pin>Use selection as original ${icon("flip")}</button>${composer()}</aside>`,
  press:
    () => `<section class="cover">${activeImage()}<div class="ink"><small>THE MOUNTAIN QUARTERLY &nbsp; &nbsp; ISSUE 04</small><h1>Alpine</h1><p>Cabins<br>of the Alps</p></div></section>
 <aside><div class="status">Art direction ${actions()}</div><h2>The cabin issue</h2><p>Choose a cover. Check the space around the title before the next edit.</p>
 ${strip()}<label class="toggle"><input type="checkbox" checked data-type> Show cover text</label>${composer("Try another cover")}</aside>`,
  deck: () => `<section class="stack"><div class="card"><button class="face" data-flip aria-label="Flip card">${activeImage()}<span class="back" hidden>${initialPrompt}</span>
 <span class="caption">${current()} ${icon("flip")}</span></button></div>${controls()}</section>
 <aside><div class="status">PRINT DECK &nbsp; / &nbsp; 01 ${actions()}</div><h1>Take<br>your pick.</h1><p>Flip the card to read its prompt.</p>${composer("Deal an edit")}</aside>`,
  recipe:
    () => `<section class="swatch"><div class="status"><h1>${current()}</h1>${actions()}</div>${activeImage()}<div class="colors"></div>${strip()}</section>
 <aside><small>PRINT RECIPE &nbsp; / &nbsp; ALPS</small><h2>Mix a scene.</h2><p>Tap a color or detail to add it to the prompt.</p><div class="ingredients">${["Powder snow", "Warm windows", "Full moon", "Wildflowers", "Peach sky", "Pine trees"].map((word) => `<button data-word="${word}">+ ${word}</button>`).join("")}</div>${composer("Remix")}</aside>`,
  orbit:
    () => `<section class="dial"><div class="circle">${activeImage()}${each((i) => pick(i, photo(i) + `<span>${num(i + 1)}</span>`))}</div></section>
 <aside><div class="status">VIEWFINDER &nbsp; / &nbsp; THE ALPS ${actions()}</div><h1>${current()}</h1>${controls()}${composer("Reframe")}</aside>`,
  chat: () => `<aside><h2>Image chat</h2><small>This conversation</small><strong>Alpine cabins</strong><small>Images</small>${each((i, item) => pick(i, photo(i) + item.name))}</aside>
 <section class="thread"><div class="status"><h1>Alpine cabins</h1>${actions()}</div><p class="bubble">${initialPrompt}</p><p>Here are four prints. Pick one to edit.</p>${strip()}${composer("Send")}</section>`,
  bench:
    () => `<aside><h2>Image studio</h2><small>Original prompt</small><p>${initialPrompt}</p><small>Outputs</small><div class="counts">${[1, 2, 4].map((n) => `<button data-count="${n}" aria-pressed="${n === 1}">${n}</button>`).join("")}</div>
 ${composer("Generate")}</aside><section class="results"><div class="status"><h1>Alpine cabins</h1> 4 images ${actions()}</div>
 <div class="tiles">${each((i, item) => pick(i, photo(i) + `<span>${num(i + 1)} &nbsp; ${item.name}</span>`))}</div></section>`,
};
const get = (selector) => document.querySelector(selector);
const all = (selector) => document.querySelectorAll(selector);
const palettes = [
  ["#25455a", "#489e9d", "#fed38f", "#ec5727", "#9caa4c"],
  ["#163436", "#566078", "#c28c98", "#fcb673", "#c3b878"],
  ["#143251", "#5176a6", "#fce9d3", "#f6ae66", "#cb311b"],
  ["#131e3a", "#293e7d", "#de5151", "#f2ca82", "#d68677"],
];
function refresh() {
  all(".active-image").forEach((span) => (span.innerHTML = photo(selected)));
  all(".source").forEach(
    (span) => (span.textContent = `image ${selected + 1}`),
  );
  all(".current").forEach((span) => (span.textContent = images[selected].name));
  all("[data-pick]").forEach((b) =>
    b.setAttribute("aria-pressed", Number(b.dataset.pick) === selected),
  );
  get("[data-save]").href = file(selected);
  if (get(".colors"))
    get(".colors").innerHTML = palettes[selected]
      .map(
        (color) =>
          `<button type="button" style="background:${color}" data-word="Add ${color}" aria-label="Add ${color}" title="${color}"></button>`,
      )
      .join("");
  if (get(".back")) {
    get(".back").hidden = true;
    get(".face .active-image").hidden = false;
  }
}
function select(i) {
  const draft = get("#draft");
  if (draft.value === edits[selected]) draft.value = edits[i];
  selected = i;
  refresh();
}
function showImages(ids, prompt) {
  modal.innerHTML = `<div class="status"><strong>${prompt ? "Sample edit" : images[selected].name}</strong><button aria-label="Close preview" data-close>${icon("close")}</button></div>
 <div class="previews">${ids.map((i) => `<figure>${photo(i)}<figcaption>${images[i].name} <a target="_blank" rel="noopener" href="${file(i)}">Original ${icon("save")}</a></figcaption></figure>`).join("")}</div>`;
  if (prompt) {
    const caption = document.createElement("p");
    caption.textContent = `Your edit to image ${selected + 1} · ${prompt}`;
    modal.append(caption);
    modal.insertAdjacentHTML(
      "beforeend",
      `<small>This demo reuses the four sample prints.</small><button class="continue" data-use="${ids[0]}">Edit ${images[ids[0]].name} ${icon("right")}</button>`,
    );
  }
  modal.showModal();
}
function handleClick(event) {
  const target = event.target.closest("button");
  if (!target) return;
  const data = target.dataset;
  if ("view" in data) switchView(data.view);
  if ("pick" in data) select(Number(data.pick));
  if ("step" in data) select((selected + Number(data.step) + 4) % 4);
  if ("zoom" in data) showImages([selected]);
  if ("close" in data) modal.close();
  if ("use" in data) {
    modal.close();
    select(Number(data.use));
    get("#draft").value = edits[selected];
    get("#draft").focus();
  }
  if ("flip" in data) {
    const back = get(".back");
    back.hidden = !back.hidden;
    get(".face .active-image").hidden = !back.hidden;
  }
  if ("pin" in data) {
    const previous = original;
    original = selected;
    get(".base").innerHTML = photo(original);
    get(".base-name").textContent = images[original].name;
    select(previous === selected ? (selected + 1) % 4 : previous);
  }
  if ("word" in data) {
    const area = get("#draft");
    area.value = `${area.value.trim()} ${data.word}.`
      .trim()
      .slice(0, area.maxLength);
    area.focus();
  }
  if ("count" in data)
    all("[data-count]").forEach((b) =>
      b.setAttribute("aria-pressed", b === target),
    );
}
function switchView(key) {
  if (document.body.className === key) return;
  const draft = get("#draft")?.value;
  const position = studies.findIndex(([id]) => id === key);
  document.title = `${studies[position][1]} · Image chat studies`;
  document.body.className = key;
  get(".workspace").innerHTML = layouts[key]();
  if (draft !== undefined) get("#draft").value = draft;
  all("[data-view]").forEach((button) =>
    button.setAttribute("aria-pressed", button.dataset.view === key),
  );
  if (requestedStudy) {
    get("[aria-label='Previous design']").href = link(
      (position + studies.length - 1) % studies.length,
    );
    get("[aria-label='Next design']").href = link(
      (position + 1) % studies.length,
    );
  }
  refresh();
}

function setupTheme() {
  const button = get("[data-theme-toggle]");
  const system = matchMedia("(prefers-color-scheme: dark)");
  const storageKey = "imagegen.theme";
  let preference;
  try {
    preference = localStorage.getItem(storageKey);
  } catch {
    // Some browsers block storage for local files.
  }

  function applyTheme() {
    const dark =
      preference === "dark" || (preference !== "light" && system.matches);
    document.body.dataset.theme = dark ? "dark" : "light";
    button.title = dark ? "Switch to light mode" : "Switch to dark mode";
    button.setAttribute("aria-label", button.title);
    button.innerHTML = icon(dark ? "sun" : "moon");
  }

  applyTheme();
  system.addEventListener("change", applyTheme);
  button.addEventListener("click", () => {
    preference = document.body.dataset.theme === "dark" ? "light" : "dark";
    applyTheme();
    try {
      localStorage.setItem(storageKey, preference);
    } catch {
      // The current page still keeps the choice across views.
    }
  });
}

function workspace() {
  const [key, name] = studies[index];
  const switchable = views.includes(key);
  const title = switchable
    ? `<div class="views" role="group" aria-label="Workspace view">
      ${views.map((id) => `<button data-view="${id}">${studies.find(([slug]) => slug === id)[1]}</button>`).join("")}
    </div>`
    : `<strong>${num(index + 1)} &nbsp; ${name}</strong>`;
  const arrows = requestedStudy
    ? `<a aria-label="Previous design">${icon("left")}</a>
    <a aria-label="Next design">${icon("right")}</a>`
    : "";
  main.innerHTML = `<nav><a href="index.html?gallery" aria-label="All designs" title="All designs">${icon("grid")}<span>All designs</span></a>
    ${title}<div><span>Offline demo</span>${switchable ? "<button data-theme-toggle></button>" : ""}${arrows}</div></nav>
    <div class="workspace"></div>`;
  switchView(key);
  if (switchable) setupTheme();
  document.addEventListener("click", handleClick);
  document.addEventListener("keydown", (event) => {
    if (modal.open || event.target.matches("input,textarea")) return;
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    const step = event.key === "ArrowLeft" ? -1 : 1;
    if (event.target.matches("[data-view]")) {
      const current = views.indexOf(event.target.dataset.view);
      const next = views[(current + step + views.length) % views.length];
      switchView(next);
      get(`[data-view="${next}"]`).focus();
      return;
    }
    select((selected + step + images.length) % images.length);
  });
  get(".split input")?.addEventListener("input", (event) =>
    get(".split").style.setProperty("--cut", event.target.value + "%"),
  );
  get("[data-type]")?.addEventListener(
    "change",
    (event) => (get(".ink").hidden = !event.target.checked),
  );
  main.addEventListener("submit", (event) => {
    event.preventDefault();
    const prompt = get("#draft").value.trim();
    if (!prompt) {
      get("#draft").focus();
      return;
    }
    const choices = [
      /turquoise|sunny/i,
      /spring|flower/i,
      /winter|snow/i,
      /night|moon/i,
    ];
    let first = choices.findIndex((pattern) => pattern.test(prompt));
    if (first < 0 || first === selected) first = (selected + 1) % 4;
    const count = Number(
      get('[data-count][aria-pressed="true"]')?.dataset.count ?? 1,
    );
    showImages(
      Array.from({ length: count }, (_, i) => (first + i) % 4),
      prompt,
    );
  });
}
if (params.has("gallery") || index < 0) gallery();
else workspace();
