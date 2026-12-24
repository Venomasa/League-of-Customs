// ============================================================================
// League of Customs - Builder: the Compare tab, build 1 next to build 2 on the same champion, level and target.
// ============================================================================

const builderHasBuild = (i) => (BUILDER.builds[i] || []).some(Boolean) || !!(BUILDER.runes[i] && builderRuneIds(BUILDER.runes[i]).length);

function builderDifference(a, b, digits, unit = "") {
  const p = 10 ** digits, d = Math.round(b * p) / p - Math.round(a * p) / p;
  return Math.abs(d) * p < 0.5 ? '<td class="is-same">same</td>' : `<td class="${d > 0 ? "is-up" : "is-down"}">${d > 0 ? "+" : "\u2212"}${builderNum(Math.abs(d), digits)}${unit}</td>`;
}

function builderCompareHtml(results) {
  const missing = [0, 1].filter((i) => !builderHasBuild(i));
  if (missing.length) {
    const i = missing[0], other = 1 - i;
    return `<div class="bd-cmp-empty"><p>${missing.length > 1 ? "Both builds are empty. Fill them to see them next to each other." : `Build ${i + 1} is empty. Fill it to compare it with build ${other + 1}.`}</p>
      ${missing.length > 1 ? "" : `<button type="button" class="bd-btn is-main" onclick="openBuilderBuild(${i})">Open build ${i + 1}</button><button type="button" class="bd-btn" onclick="copyBuilderBuild(${other})">Copy build ${other + 1} to it</button>`}</div>`;
  }
  const any = builderChamp().any, [a, b] = results, t = BUILDER.target;
  const line = (label, x, y, digits, unit = "", icon = "") => {
    const p = 10 ** digits, d = Math.round(y * p) - Math.round(x * p);
    return `<tr><th scope="row"><span>${icon}${label}</span></th><td class="${d < 0 ? "is-best" : ""}">${builderNum(x, digits)}${unit}</td><td class="${d > 0 ? "is-best" : ""}">${builderNum(y, digits)}${unit}</td>${builderDifference(x, y, digits, unit)}</tr>`;
  };
  const head = (title) => `<tr class="bd-cmp-group"><th scope="colgroup" colspan="4">${title}</th></tr>`;
  const stats = (any ? BUILDER_ANY_ROWS : BUILDER_ROWS).map(([title, rows]) => {
    const shown = rows.filter((r) => builderRowShown(r[2], a, any) || builderRowShown(r[2], b, any));
    return shown.length ? head(title) + shown.map(([icon, label, key, digits, unit]) => line(label, a[key], b[key], digits, unit, STAT_ICONS[icon])).join("") : "";
  }).join("");
  // Each ability at its last rank; damage that grows with the level at the level that is set.
  const damage = any ? [] : results.map((r) => abilityRows(getChampionSkillsData(BUILDER.champ), r, t));
  const at = (row) => row.damage[row.damage.length > 6 ? Math.min(BUILDER.level, row.damage.length) - 1 : row.damage.length - 1];
  const spells = any ? "" : head(`Damage on a target with ${builderNum(t.hp)} health, ${t.armor} armor and ${t.mr} magic resist`)
    + line("Basic attacks per second", a.dpsRaw * damageTaken("physical", a, t), b.dpsRaw * damageTaken("physical", b, t), 0)
    + damage[0].map((row, i) => (row.damage && damage[1][i] && damage[1][i].damage ? line(`<kbd>${row.key}</kbd> ${escapeHtml(row.label)}`, at(row), at(damage[1][i]), 0) : "")).join("");
  const card = (i) => {
    const runes = BUILDER.runes[i], key = runes.primary[0] && builderRuneById(runes.primary[0]), second = builderTree(runes.secondaryTreeId);
    return `<div class="bd-cmp-card"><b>Build ${i + 1}</b><span class="bd-gold">${STAT_ICONS.gold}${builderNum(results[i].gold)}</span>
      <span class="bd-saved-items">${key ? `<img src="${lolRuneIconUrl(key)}" alt="${escapeHtml(key.name)}" data-rune-tip="${key.id}">` : ""}${second ? `<img class="is-tree" src="${lolRuneIconUrl(second)}" alt="${escapeHtml(second.name)}" title="${escapeHtml(second.name)}">` : ""}${BUILDER.builds[i].filter(Boolean).map((id) => builderOwnBoots(id)).map((id) => `<img src="${lolItemIconUrl(id)}" alt="${escapeHtml(builderPlain(lolItemName(id)))}" data-item-tip="${id}">`).join("")}</span></div>`;
  };
  return `<div class="bd-cmp-cards">${card(0)}${card(1)}</div>
    <table class="bd-cmp"><thead><tr><td></td><th scope="col">Build 1</th><th scope="col">Build 2</th><th scope="col">Build 2 has</th></tr></thead><tbody>${stats}${spells}</tbody></table>
    <div class="bd-notes"><p>${any ? "What the items and runes add to any champion." : `Both on ${escapeHtml(builderChamp().name)} at level ${BUILDER.level}. Abilities are at their highest rank, after the target's resistances. Change the target in the Ability damage tab.`}</p><p>What is not counted in each build is written under its Stats.</p></div>`;
}
