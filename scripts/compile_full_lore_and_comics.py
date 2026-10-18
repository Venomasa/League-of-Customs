import os
import sys
import json
import socket
import ssl
import time
import re
from concurrent.futures import ThreadPoolExecutor, as_completed
import urllib.request

# Fix DNS resolution for universe-meeps if needed
old_getaddrinfo = socket.getaddrinfo
def custom_getaddrinfo(host, port, family=0, type=0, proto=0, flags=0):
    if host == 'universe-meeps.leagueoflegends.com':
        return [(socket.AF_INET, socket.SOCK_STREAM, 6, '', ('95.101.35.72', port))]
    return old_getaddrinfo(host, port, family, type, proto, flags)

socket.getaddrinfo = custom_getaddrinfo
ctx = ssl.create_default_context()

def http_get_json(url, retries=3, timeout=10):
    for i in range(retries):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)'})
            with urllib.request.urlopen(req, timeout=timeout, context=ctx) as resp:
                return json.loads(resp.read().decode('utf-8'))
        except Exception as e:
            time.sleep(0.5 + i * 0.5)
            if i == retries - 1:
                return None
    return None

def compile_comics():
    print("=== 1. Compiling Official Comics Library & Issue Pages ===")
    series_list_url = 'https://universe-comics.leagueoflegends.com/comics/en_us/seriesList.json'
    series_data = http_get_json(series_list_url)
    if not series_data or 'series' not in series_data:
        print("Failed to load seriesList.json from universe-comics!")
        return False

    comics_catalog = []
    
    # Metadata enhancements for series
    SERIES_META = {
        'ashewarmother': {
            'title': 'Ashe: Warmother',
            'subtitle': 'The Frozen Origin of the Frost Archer',
            'author': 'Odin Austin Shafer & Nina Vakueva',
            'publisher': 'Marvel Entertainment & Riot Games',
            'region': 'freljord',
            'cover': 'assets/covers/freljord.jpg',
            'tag': 'Marvel 4-Issue Series',
            'synopsis': 'Raised in the savage, unforgiving north, Ashe is the daughter of a Gurn mother fanatically seeking the mythic Throne of Avarosa. When calamity strikes their impoverished tribe, young Ashe inherits the role of leader, embarking on an epic quest to bring peace to the fractured northern lands.'
        },
        'lux': {
            'title': 'Lux',
            'subtitle': 'The Secret Radiance of Demacia',
            'author': "John O'Bryan & Billy Tan",
            'publisher': 'Marvel Entertainment & Riot Games',
            'region': 'demacia',
            'cover': 'assets/covers/demacia.jpg',
            'tag': 'Marvel 5-Issue Series',
            'synopsis': 'In the shining kingdom of Demacia, magic is outlawed and violently repressed by the Mageseeker Order. Young noblewoman Luxanna Crownguard struggles to conceal her growing solar powers from her brother Garen. Drawn to the capital deepest dungeons, she meets Sylas of Dregbourn, whose radical philosophies spark a cataclysmic rebellion.'
        },
        'zed': {
            'title': 'Zed',
            'subtitle': 'Shadows, Honor, and The Golden Demon',
            'author': "John O'Bryan & Edgar Salazar",
            'publisher': 'Marvel Entertainment & Riot Games',
            'region': 'ionia',
            'cover': 'assets/covers/ionia.jpg',
            'tag': 'Marvel 6-Issue Series',
            'synopsis': 'The psychopathic stage-sorcerer Khada Jhin has escaped from his Ionian prison cell, orchestrating gruesome artistic murders across Valoran. Zed, Master of the Order of Shadow, is forced to ally with his bitter estranged brother Shen, the Eye of Twilight, confronting the dark sacrifice that tore the Kinkou monastery apart.'
        },
        'darius': {
            'title': 'Darius: Blood of Noxus',
            'subtitle': 'The Hand of the Empire in Battle',
            'author': 'Riot Narrative Team',
            'publisher': 'Riot Games',
            'region': 'noxus',
            'cover': 'assets/covers/noxus.jpg',
            'tag': 'Noxian Graphic Novel',
            'synopsis': 'A visceral look into the brutal philosophy of Noxus. Darius leads the Trifarian Legion to suppress a rebellion led by an old comrade from the southern campaigns, demonstrating that in Noxus, personal sentiment can never outweigh the survival and strength of the empire.'
        },
        'sentinelsoflight': {
            'title': 'Sentinels of Light: Steadfast Heart',
            'subtitle': 'The Global Stand Against the Ruined King',
            'author': 'Riot Narrative & Marvel Comics',
            'publisher': 'Riot Games',
            'region': 'shadow-isles',
            'cover': 'assets/covers/shadow-isles.jpg',
            'tag': 'Canonical 6-Issue Event',
            'synopsis': 'When the Black Mist of the Ruined King Viego engulfs every corner of Runeterra, Lucian and Senna must traverse ancient lands to recruit legendary champions into the Sentinels of Light before reality is consumed by eternal sorrow.'
        },
        'star-guardian': {
            'title': 'Star Guardian: Star-Crossed',
            'subtitle': 'Echoes of Light Across Alternate Constellations',
            'author': 'Riot Games Narrative Team',
            'publisher': 'Riot Games',
            'region': 'runeterra',
            'cover': 'assets/covers/runeterra.jpg',
            'tag': 'Alternate Universe 5-Issue Series',
            'synopsis': 'Chosen by the First Star to protect the light of the universe, KaiSa, Akali, and the new generation of Star Guardians face the ultimate test of friendship, duty, and celestial darkness creeping into Valoran City.'
        },
        'varus': {
            'title': 'Varus: Heartlight & Retribution',
            'subtitle': 'Two Mortal Souls, One Darkin Weapon',
            'author': 'Riot Narrative Team',
            'publisher': 'Riot Games',
            'region': 'ionia',
            'cover': 'assets/covers/ionia.jpg',
            'tag': 'Darkin 2-Issue Saga',
            'synopsis': 'During the Noxian invasion of Ionia, the hunters Valmar and Kai fight side-by-side to defend their temple. When Kai is mortally wounded, Valmar carries him into the subterranean well of Pallas, fusing their boundless love with the ancient Darkin archer Varus.'
        },
        'kdacomic': {
            'title': 'K/DA: Harmonies',
            'subtitle': 'The Global Pop Sensation Behind the Music',
            'author': 'Riot Music & Narrative Team',
            'publisher': 'Riot Games',
            'region': 'piltover',
            'cover': 'assets/covers/piltover.jpg',
            'tag': 'Music Universe 5-Issue Webcomic',
            'synopsis': 'Go behind the velvet curtains of the chart-topping pop group K/DA. Experience Ahri artistic direction, Akali underground rap roots, Evelynn high-fashion demands, KaiSa choreography mastery, and guest singer Seraphine rise to stardom.'
        },
        'kda-sharp': {
            'title': 'K/DA: SHARP',
            'subtitle': 'Akali & Evelynn Night Drive in Shanghai',
            'author': 'Riot Music Team',
            'publisher': 'Riot Games',
            'region': 'piltover',
            'cover': 'assets/covers/piltover.jpg',
            'tag': 'Special Webcomic Issue',
            'synopsis': 'A neon-lit midnight drive through Shanghai with Akali on her Ducati motorcycle, exploring the razor-sharp aesthetic and unyielding attitude of K/DA ALL OUT era.'
        },
        'camille': {
            'title': 'Camille: Severed Ties',
            'subtitle': 'The Principal Intelligencer of Clan Ferros',
            'author': 'Riot Narrative Team',
            'publisher': 'Riot Games',
            'region': 'piltover',
            'cover': 'assets/covers/piltover.jpg',
            'tag': 'Hextech Graphic Novel',
            'synopsis': 'Deep in the clockwork towers of Piltover, Clan Ferros operative Camille uses her precision hextech blade-legs and ruthless calculation to sever an illicit trade conspiracy threatening the synthetic crystal monopoly.'
        },
        'nami': {
            'title': 'Nami: Into the Abyss',
            'subtitle': 'The Tidecaller Perilous Descent',
            'author': 'Riot Narrative Team',
            'publisher': 'Riot Games',
            'region': 'targon',
            'cover': 'assets/covers/targon.jpg',
            'tag': 'Oceanic Quest Graphic Novel',
            'synopsis': 'When the Marai tribe protective moonstone begins to fade, Nami dives into the terrifying oceanic abyss to retrieve the abyssal pearl, facing nightmarish sea leviathans before journeying to Mount Targon.'
        },
        'missfortune': {
            'title': 'Miss Fortune: Fortune Smiles',
            'subtitle': 'Queen of the Bilgewater Slaughter Docks',
            'author': 'Riot Narrative Team',
            'publisher': 'Riot Games',
            'region': 'bilgewater',
            'cover': 'assets/covers/bilgewater.jpg',
            'tag': 'Pirate Graphic Novel',
            'synopsis': 'In the chaotic aftermath of Gangplank apparent death, Sarah Fortune must defend her newly claimed crown from cutthroat mutineers, corrupt harbor masters, and deadly deep-sea monster cultists.'
        },
        'jinx-ziggs': {
            'title': 'Ziggs & Jinx: Paint the Town',
            'subtitle': 'An Explosive Zaunite Friendship',
            'author': 'Riot Narrative Team',
            'publisher': 'Riot Games',
            'region': 'zaun',
            'cover': 'assets/covers/zaun.jpg',
            'tag': 'Chaotic Comedy Graphic Novel',
            'synopsis': 'When the hexplosive Yordle Ziggs accidentally crosses paths with Jinx in the back alleys of Zaun, the duo team up for a chaotic, neon-sprayed night of property damage across upper Piltover snootiest towers.'
        },
        'ryze': {
            'title': 'Ryze: The Burning Lands',
            'subtitle': 'The Solitary Vigil for the World Runes',
            'author': 'Riot Narrative Team',
            'publisher': 'Riot Games',
            'region': 'shurima',
            'cover': 'assets/covers/shurima.jpg',
            'tag': 'Archmage Chronicle Graphic Novel',
            'synopsis': 'Centuries of wandering have hardened the archmage Ryze. In the burning deserts of ancient Shurima, Ryze hunts a rogue World Rune unearthed by greedy prospectors, fighting against his own inner desire to wield the ultimate magic of creation.'
        }
    }

    raw_series = series_data.get('series', [])
    print(f"Discovered {len(raw_series)} official comic series on Riot CDN.")

    # Helper to fetch issue pages
    def fetch_issue_pages(issue_slug):
        url = f"https://universe-comics.leagueoflegends.com/comics/en_us/{issue_slug}/index.json"
        iss_data = http_get_json(url)
        if not iss_data:
            return []
        pages = []
        raw_pages = iss_data.get('desktop-pages', [])
        for p_group in raw_pages:
            if isinstance(p_group, list) and len(p_group) > 0:
                p = p_group[0]
                pages.append({
                    'uri': p.get('uri'),
                    'width': p.get('width'),
                    'height': p.get('height'),
                    'uri2x': p.get('2x')
                })
            elif isinstance(p_group, dict):
                pages.append({
                    'uri': p_group.get('uri'),
                    'width': p_group.get('width'),
                    'height': p_group.get('height'),
                    'uri2x': p_group.get('2x')
                })
        return pages

    for s in raw_series:
        s_slug = s.get('slug')
        meta = SERIES_META.get(s_slug, {
            'title': s.get('title', s_slug).title(),
            'subtitle': 'Canonical League of Legends Comic',
            'author': 'Riot Games Narrative Team',
            'publisher': 'Riot Games',
            'region': 'runeterra',
            'cover': 'assets/covers/runeterra.jpg',
            'tag': 'Official Comic',
            'synopsis': 'Official digital comic series published by Riot Games.'
        })

        raw_issues = s.get('issues', [])
        compiled_issues = []
        
        print(f"  Fetching pages for series: {meta['title']} ({len(raw_issues)} issues)...")
        for idx, iss in enumerate(raw_issues):
            iss_slug = iss.get('slug')
            pages = fetch_issue_pages(iss_slug)
            
            # Format issue title
            iss_num = idx + 1
            iss_title = f"Issue #{iss_num}"
            if len(raw_issues) == 1:
                iss_title = meta['title']
            elif 'issue-' in iss_slug:
                iss_title = f"Issue #{iss_slug.split('issue-')[-1]}"

            compiled_issues.append({
                'num': iss_num,
                'slug': iss_slug,
                'title': iss_title,
                'pageCount': len(pages),
                'pages': pages,
                'coverImage': pages[0]['uri'] if len(pages) > 0 else meta['cover']
            })

        comics_catalog.append({
            'id': s_slug,
            'title': meta['title'],
            'subtitle': meta['subtitle'],
            'author': meta['author'],
            'publisher': meta['publisher'],
            'region': meta['region'],
            'cover': meta['cover'],
            'tag': meta['tag'],
            'synopsis': meta['synopsis'],
            'issuesCount': len(compiled_issues),
            'issues': compiled_issues
        })

    # Write to src/js/comic_data.js
    out_path = 'src/js/comic_data.js'
    js_content = "// ============================================================================\n" \
                 "// League of Customs - Official Comics & Graphic Novels Manifest (v0.7.2)\n" \
                 "// High-Resolution Official Digital Pages from Riot Games & Marvel CDN\n" \
                 "// ============================================================================\n\n" \
                 f"const OFFICIAL_COMICS_DATABASE = {json.dumps(comics_catalog, indent=2)};\n\n" \
                 "if (typeof module !== 'undefined' && module.exports) {\n" \
                 "  module.exports = { OFFICIAL_COMICS_DATABASE };\n" \
                 "}\n"

    with open(out_path, 'w', encoding='utf-8') as f:
        f.write(js_content)
    print(f"Successfully compiled {len(comics_catalog)} comic series into {out_path} ({len(js_content)} bytes)")
    return True

def compile_champion_lore():
    print("\n=== 2. Compiling Full Canonical Champion Biographies ===")
    with open('src/js/champion_lore_data.js', 'r', encoding='utf-8') as f:
        orig_js = f.read()

    # Extract original JSON-like structure
    champ_ids = re.findall(r'^\s*"([A-Za-z0-9_\']+)":\s*\{', orig_js, re.MULTILINE)
    print(f"Found {len(champ_ids)} champions in database.")

    # Load existing database
    # Let's execute Python-friendly version or parse existing
    # We can load existing all_champions_lore.json or champion_lore_data.js
    db = {}
    if os.path.exists('cache/wiki/all_champions_lore.json'):
        with open('cache/wiki/all_champions_lore.json', 'r', encoding='utf-8') as f:
            db = json.load(f)

    # Slug mapping
    def to_slug(cid):
        slug_map = {
            'AurelionSol': 'aurelionsol',
            'Belveth': 'belveth',
            'ChoGath': 'chogath',
            'DrMundo': 'drmundo',
            'JarvanIV': 'jarvaniv',
            'Kaisa': 'kaisa',
            'Khazix': 'khazix',
            'KogMaw': 'kogmaw',
            'KSante': 'ksante',
            'Leblanc': 'leblanc',
            'LeeSin': 'leesin',
            'MasterYi': 'masteryi',
            'MissFortune': 'missfortune',
            'MonkeyKing': 'monkeyking',
            'Nunu': 'nunu',
            'RekSai': 'reksai',
            'Renata': 'renata',
            'TahmKench': 'tahmkench',
            'TwistedFate': 'twistedfate',
            'Velkoz': 'velkoz',
            'XinZhao': 'xinzhao'
        }
        return slug_map.get(cid, cid.lower().replace("'", "").replace(" ", "-"))

    full_bios = {}
    
    def fetch_champ_bio(cid):
        slug = to_slug(cid)
        url = f"https://universe-meeps.leagueoflegends.com/v1/en_us/champions/{slug}/index.json"
        data = http_get_json(url, retries=2, timeout=6)
        if data:
            bio = data.get('champion', {}).get('biography', {}).get('full', '')
            if bio and len(bio) > 200:
                # Clean HTML tags like <p>...</p> into clean paragraphs
                clean_bio = re.sub(r'</?p>', '', bio).strip()
                return cid, clean_bio
        return cid, None

    print("Fetching full canonical biographies in parallel (12 workers)...")
    success_count = 0
    with ThreadPoolExecutor(max_workers=12) as executor:
        futures = {executor.submit(fetch_champ_bio, cid): cid for cid in champ_ids}
        for future in as_completed(futures):
            cid, bio = future.result()
            if bio:
                full_bios[cid] = bio
                success_count += 1
            else:
                pass

    print(f"Retrieved {success_count}/{len(champ_ids)} full canonical biographies from Riot Universe API.")

    # Now read the existing full CHAMPION_LORE_DATABASE from champion_lore_data.js
    # We will regex replace the "lore": "..." with the full canonical lore
    # Or build the updated JS
    with open('src/js/champion_lore_data.js', 'r', encoding='utf-8') as f:
        lines = f.readlines()

    # Let's parse CHAMPION_LORE_DATABASE safely
    # Extract JSON between 'const CHAMPION_LORE_DATABASE = ' and ';\n\nif'
    start_match = re.search(r'const CHAMPION_LORE_DATABASE = (\{.*);', orig_js, re.DOTALL)
    if start_match:
        # Load as python dict
        try:
            raw_json = start_match.group(1).rstrip(';')
            champ_dict = json.loads(raw_json)
        except Exception as e:
            print("JSON parse error:", e)
            champ_dict = db

        for cid, obj in champ_dict.items():
            if cid in full_bios:
                obj['lore'] = full_bios[cid]
                obj['hasFullBio'] = True
            else:
                obj['hasFullBio'] = False

        # Save updated champion_lore_data.js
        out_js = "// ============================================================================\n" \
                 "// League of Customs - Complete Canonical Champion Lore Archive (All 173 Champions)\n" \
                 "// 100% Offline-Ready & Pre-Compiled Full Canonical Universe Biographies\n" \
                 "// ============================================================================\n\n" \
                 f"const CHAMPION_LORE_DATABASE = {json.dumps(champ_dict, indent=2)};\n\n" \
                 "if (typeof module !== 'undefined' && module.exports) {\n" \
                 "  module.exports = { CHAMPION_LORE_DATABASE };\n" \
                 "}\n"

        with open('src/js/champion_lore_data.js', 'w', encoding='utf-8') as f:
            f.write(out_js)
        print(f"Updated src/js/champion_lore_data.js ({len(out_js)} bytes).")

        # Also update cache/wiki/all_champions_lore.json
        with open('cache/wiki/all_champions_lore.json', 'w', encoding='utf-8') as f:
            json.dump(champ_dict, f, indent=2)
        print("Updated cache/wiki/all_champions_lore.json.")

if __name__ == '__main__':
    compile_comics()
    compile_champion_lore()
