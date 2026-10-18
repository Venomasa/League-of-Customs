#!/usr/bin/env python3
# ==============================================================================
# League of Customs - Hextech Wiki In-Game Calculations & Abilities Compiler
# Compiles canonical in-game champion abilities, scalings, and item effects
# from Meraki Analytics / League Wiki data into offline-ready standalone JS.
# ==============================================================================

import urllib.request
import json
import re
import os
import sys

CHAMPIONS_URL = 'https://cdn.merakianalytics.com/riot/lol/resources/latest/en-US/champions.json'
ITEMS_URL = 'https://cdn.merakianalytics.com/riot/lol/resources/latest/en-US/items.json'
OUTPUT_FILE = os.path.join('src', 'js', 'wiki_calc_data.js')

def eval_simple_math(expr):
    """Safely evaluates basic arithmetic expressions like 75*0.2 or 5/4."""
    expr_clean = expr.strip()
    if re.match(r'^[0-9\.\s\+\-\*\/]+$', expr_clean):
        try:
            val = eval(expr_clean)
            if isinstance(val, float):
                return f"{round(val, 3)}".rstrip('0').rstrip('.')
            return str(val)
        except Exception:
            return expr_clean
    return expr_clean

def clean_wiki_text(text):
    if not text:
        return ''
    t = str(text)

    # 1. Variable definitions and references
    vars_dict = {}
    def def_echo(m):
        k, v = m.group(1), m.group(2)
        vars_dict[k] = v
        return v
    t = re.sub(r'\{\{#vardefineecho:([a-zA-Z0-9_]+)\|([^}]+)\}\}', def_echo, t)
    t = re.sub(r'\{\{#var:([a-zA-Z0-9_]+)\}\}', lambda m: vars_dict.get(m.group(1), ''), t)

    # 2. MediaWiki template resolutions
    for _ in range(8):
        # Range/Melee differential: {{rd|melee|ranged}} -> (Melee: melee / Ranged: ranged)
        t = re.sub(r'\{\{rd\|([^|{}]+)\|([^|{}]+)\}\}', r'(Melee: \1 / Ranged: \2)', t)
        
        # Cast range icons: {{tip|cr|...}} -> ''
        t = re.sub(r'\{\{tip\|cr\|[^\}]*\}\}', '', t)
        t = re.sub(r'\{\{tip\|cr\}\}', '', t)
        
        # Tooltip links: {{tip|link|display}} -> display
        t = re.sub(r'\{\{tip\|[^|{}]+(?:\|([^|{}]+))+\}\}', r'\1', t)
        t = re.sub(r'\{\{tip\|([^|{}]+)\}\}', r'\1', t)
        
        # Text tooltip: {{tt|display|desc}} -> display
        t = re.sub(r'\{\{tt\|([^|{}]+)\|([^|{}]+)\}\}', r'\1', t)
        
        # Formatted decimal: {{fd|num}}
        t = re.sub(r'\{\{fd\|([^|{}]+)\}\}', lambda m: eval_simple_math(m.group(1)), t)
        
        # Ability power / math: {{ap|expr}}
        t = re.sub(r'\{\{ap\|([^|{}]+)\}\}', lambda m: eval_simple_math(m.group(1)), t)
        
        # Fraction / text: {{ft|...}}
        t = re.sub(r'\{\{ft\|([^|{}]+)\}\}', r'\1', t)
        
        # Recurring decimal: {{recurring|6}} -> 6
        t = re.sub(r'\{\{recurring\|([^|{}]+)\}\}', r'\1', t)
        
        # Stats / Ability scaling: {{as|val|type}}
        def as_sub(m):
            v1 = m.group(1).strip()
            v2 = m.group(2).strip()
            # If v2 is internal wiki stat tag (e.g. hsp, ad, ap, hp, armor, mr, ms, as)
            if v2.lower() in ['hsp', 'ad', 'ap', 'hp', 'armor', 'mr', 'ms', 'as', 'gold', 'mana', 'lethality', 'haste']:
                return v1
            # If v1 already contains v2
            if v2.lower() in v1.lower():
                return v1
            # If v1 is a number or formula and v2 is damage type
            return f'{v1} {v2}'
        t = re.sub(r'\{\{as\|([^|{}]+)\|([^|{}]+)\}\}', as_sub, t)
        t = re.sub(r'\{\{as\|([^|{}]+)\}\}', r'\1', t)
        
        # Progression: {{pp|...}}
        def pp_sub(m):
            content = m.group(1)
            parts = content.split('|')
            for p in parts:
                if ' to ' in p:
                    # Clean out internal formulas or loop limits
                    clean_range = re.sub(r'\s*for\s+\d+', '', p).strip()
                    # Resolve math if any
                    m_range = re.match(r'^([0-9\.\*\+\-\/]+)\s+to\s+([0-9\.\*\+\-\/]+)$', clean_range)
                    if m_range:
                        n1 = eval_simple_math(m_range.group(1))
                        n2 = eval_simple_math(m_range.group(2))
                        return f'{n1} - {n2} (based on level)'
                    return f'{clean_range} (based on level)'
            # If there is an alternate display label
            for p in reversed(parts):
                if not any(k in p for k in ['=', 'key', 'type', 'round', 'formula', 'showtype']):
                    return p.strip()
            return parts[0]
        t = re.sub(r'\{\{pp\|([^}]+)\}\}', pp_sub, t)
        
        # Generic multi-param template: prefer last param if it reads like display text
        def generic_sub(m):
            inner = m.group(1)
            parts = inner.split('|')
            last = parts[-1].strip()
            if not any(k in last for k in ['=', 'key', 'type', 'icononly']):
                return last
            return parts[0].strip()
        t = re.sub(r'\{\{([^|{}]+(?:\|[^|{}]+)+)\}\}', generic_sub, t)
        t = re.sub(r'\{\{[^|{}]+\}\}', '', t)

    # 3. Wiki links [[target|display]] -> display, [[display]] -> display
    t = re.sub(r'\[\[(?:[^|\]]+\|)?([^\]]+)\]\]', r'\1', t)

    # 4. Bold / italic
    t = re.sub(r"'''(.*?)'''", r'<b>\1</b>', t)
    t = re.sub(r"''(.*?)''", r'<i>\1</i>', t)

    # 5. Clean leftover pipe artifacts
    t = re.sub(r'cr\|icononly\s*=\s*true', '', t)
    # e.g. "slow|slows" -> "slows", "dash|dashes" -> "dashes", "stasis (buff)|stasis" -> "stasis"
    t = re.sub(r'\b[a-zA-Z0-9_\-#\(\)\s]+\|([a-zA-Z0-9_\- ]+)', r'\1', t)
    # e.g. "75|magic damage" -> "75 magic damage"
    t = re.sub(r'(\d+)\|([a-zA-Z ]+)', r'\1 \2', t)

    # 6. Clean dangling delimiters
    t = re.sub(r'\}\}', '', t)
    t = re.sub(r'\]\]', '', t)
    t = re.sub(r'\s{2,}', ' ', t).strip()
    return t

def format_modifiers(modifiers):
    """
    Given an array of modifiers from Meraki leveling, format into a canonical in-game string:
    e.g. 45 / 70 / 95 / 120 / 145 (+ 65% AD) (+ 60% AP)
    """
    if not modifiers:
        return ''
    base_parts = []
    ratio_parts = []
    
    for mod in modifiers:
        vals = mod.get('values', [])
        units = mod.get('units', [])
        if not vals:
            continue
        
        is_flat_scalar = len(vals) > 0 and all(v == vals[0] for v in vals)
        unit_str = (units[0] if units else '').strip()
        
        # Determine if this is a scaling ratio (e.g. % AD, % AP, % bonus AD, per 100 AP)
        is_ratio = any(k in unit_str.lower() for k in [
            'ad', 'ap', 'health', 'armor', 'mr', 'resist', 'mana', 
            'lethality', 'haste', 'stack', 'feast', 'target'
        ]) or unit_str.startswith('%')
        
        if is_ratio or (is_flat_scalar and unit_str and '%' in unit_str):
            if is_flat_scalar:
                v_str = f"{vals[0]}"
                if v_str.endswith('.0'): v_str = v_str[:-2]
                ratio_parts.append(f"(+ {v_str}{unit_str})")
            else:
                formatted_vals = []
                for v in vals:
                    s = f"{v}"
                    if s.endswith('.0'): s = s[:-2]
                    formatted_vals.append(s)
                v_str = ' / '.join(formatted_vals)
                ratio_parts.append(f"(+ {v_str}{unit_str})")
        else:
            formatted_vals = []
            for v in vals:
                s = f"{v}"
                if s.endswith('.0'): s = s[:-2]
                formatted_vals.append(s)
            val_str = ' / '.join(formatted_vals)
            if unit_str:
                val_str += f" {unit_str}"
            base_parts.append(val_str)
            
    res = ' '.join(base_parts)
    if ratio_parts:
        if res:
            res += ' ' + ' '.join(ratio_parts)
        else:
            res = ' '.join(ratio_parts)
    return res

def process_champion_abilities(champ_data):
    slots_data = {}
    abilities = champ_data.get('abilities', {})
    
    for slot in ['P', 'Q', 'W', 'E', 'R']:
        ab_list = abilities.get(slot, [])
        if not ab_list:
            continue
            
        slot_entries = []
        for ab in ab_list:
            ab_name = ab.get('name', '')
            effects = ab.get('effects', [])
            
            sub_effects = []
            leveling_rows = []
            ratios_set = []
            
            for eff in effects:
                raw_desc = clean_wiki_text(eff.get('description', ''))
                eff_leveling = eff.get('leveling', [])
                
                eff_lev_formatted = []
                for lev in eff_leveling:
                    attr = lev.get('attribute', '')
                    mods = lev.get('modifiers', [])
                    val_str = format_modifiers(mods)
                    if val_str:
                        eff_lev_formatted.append({'label': attr, 'val': val_str})
                        leveling_rows.append({'label': attr, 'val': val_str})
                        
                        for m in mods:
                            u = (m.get('units', [''])[0] if m.get('units') else '').strip()
                            v = m.get('values', [0])[0] if m.get('values') else 0
                            if any(k in u.lower() for k in ['ad', 'ap', 'health', 'armor', 'mr', 'mana']):
                                ratios_set.append({'val': v, 'type': u.replace('%', '').strip(), 'full': f"+{v}{u}"})

                sub_effects.append({
                    'desc': raw_desc,
                    'leveling': eff_lev_formatted
                })
                
            cd_dict = ab.get('cooldown') or {}
            cost_dict = ab.get('cost') or {}
            cooldown_mods = cd_dict.get('modifiers', []) if isinstance(cd_dict, dict) else []
            cost_mods = cost_dict.get('modifiers', []) if isinstance(cost_dict, dict) else []
            
            cd_str = ''
            if cooldown_mods and cooldown_mods[0].get('values'):
                vals = [str(x)[:-2] if str(x).endswith('.0') else str(x) for x in cooldown_mods[0]['values']]
                cd_str = ' / '.join(vals)
                
            cost_str = ''
            if cost_mods and cost_mods[0].get('values'):
                vals = [str(x)[:-2] if str(x).endswith('.0') else str(x) for x in cost_mods[0]['values']]
                cost_str = ' / '.join(vals)
                
            slot_entries.append({
                'name': ab_name,
                'cooldown': cd_str,
                'cost': cost_str,
                'effects': sub_effects,
                'leveling': leveling_rows,
                'scalings': ratios_set
            })
            
        slots_data[slot] = slot_entries
    return slots_data

def build_database():
    print("=== Compiling Hextech Wiki In-Game Calculations & Abilities Database ===")
    
    # 1. Fetch Champions
    print(f"Fetching champions from {CHAMPIONS_URL}...")
    req = urllib.request.Request(CHAMPIONS_URL, headers={'User-Agent': 'Mozilla/5.0'})
    with urllib.request.urlopen(req, timeout=20) as resp:
        meraki_champs = json.loads(resp.read().decode('utf-8'))
    print(f"  -> Successfully fetched {len(meraki_champs)} champions.")

    # 2. Fetch Items
    print(f"Fetching items from {ITEMS_URL}...")
    req_items = urllib.request.Request(ITEMS_URL, headers={'User-Agent': 'Mozilla/5.0'})
    with urllib.request.urlopen(req_items, timeout=15) as resp:
        meraki_items = json.loads(resp.read().decode('utf-8'))
    print(f"  -> Successfully fetched {len(meraki_items)} items.")

    # 3. Process Champions
    print("Processing champions abilities, recasts, and scalings...")
    compiled_champs = {}
    legacy_scalings = {}
    
    for champ_name, champ_data in meraki_champs.items():
        processed_slots = process_champion_abilities(champ_data)
        compiled_champs[champ_name] = processed_slots
        
        # Legacy backward-compatible mapping for any code looking at WIKI_SKILL_SCALINGS
        legacy_scalings[champ_name] = {}
        for slot, abs_ in processed_slots.items():
            if abs_:
                primary = abs_[0]
                legacy_scalings[champ_name][slot] = {
                    'name': primary['name'],
                    'leveling': primary['leveling'],
                    'scalings': primary['scalings']
                }

    # 4. Process Items
    print("Processing items passives, actives, and in-game formulas...")
    compiled_items = {}
    for item_id, item_data in meraki_items.items():
        passives = []
        for p in item_data.get('passives', []):
            p_name = p.get('name')
            p_effects = clean_wiki_text(p.get('effects', ''))
            p_cd = p.get('cooldown')
            if p_name or p_effects:
                passives.append({
                    'name': p_name,
                    'effects': p_effects,
                    'cooldown': str(p_cd) if p_cd is not None else None
                })
                
        actives = []
        for a in item_data.get('active', []):
            a_name = a.get('name')
            a_effects = clean_wiki_text(a.get('effects', ''))
            a_cd = a.get('cooldown')
            if a_name or a_effects:
                actives.append({
                    'name': a_name,
                    'effects': a_effects,
                    'cooldown': str(a_cd) if a_cd is not None else None
                })
                
        if passives or actives:
            compiled_items[str(item_id)] = {
                'passives': passives,
                'actives': actives
            }

    print(f"  -> Processed {len(compiled_champs)} champions and {len(compiled_items)} items.")

    # 5. Write to src/js/wiki_calc_data.js
    os.makedirs(os.path.dirname(OUTPUT_FILE), exist_ok=True)
    with open(OUTPUT_FILE, 'w', encoding='utf-8') as f:
        f.write("// ============================================================================\n")
        f.write("// League of Customs - In-Game Champion Abilities, Scalings & Item Database\n")
        f.write("// Canonical base damages across ranks, AP/AD/HP/Resist ratios, and item passives.\n")
        f.write("// Bundled and offline-ready for 100% resilient standalone execution.\n")
        f.write("// ============================================================================\n\n")
        
        # WIKI_CHAMPION_SKILLS (Rich in-game skills)
        champs_json = json.dumps(compiled_champs, separators=(',', ':'), ensure_ascii=False)
        f.write(f"const WIKI_CHAMPION_SKILLS = {champs_json};\n\n")
        
        # WIKI_SKILL_SCALINGS (Legacy backward compatibility)
        legacy_json = json.dumps(legacy_scalings, separators=(',', ':'), ensure_ascii=False)
        f.write(f"const WIKI_SKILL_SCALINGS = {legacy_json};\n\n")
        
        # WIKI_ITEM_EFFECTS (Cleaned in-game item passives & actives)
        items_json = json.dumps(compiled_items, separators=(',', ':'), ensure_ascii=False)
        f.write(f"const WIKI_ITEM_EFFECTS = {items_json};\n")

    size_kb = round(os.path.getsize(OUTPUT_FILE) / 1024, 1)
    print(f"=== Successfully generated {OUTPUT_FILE} ({size_kb} KB) ===")

if __name__ == '__main__':
    build_database()
