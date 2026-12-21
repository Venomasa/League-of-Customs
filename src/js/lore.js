// ============================================================================
// League of Customs - Runeterra Universe & Lore Controller (v0.7.1)
// Comprehensive Canonical Lore Archive: All 173 Champions, 14 Regions,
// 15 Epic Historical Sagas, 15-Epoch Timeline, and Canonical Rivalries & Bonds.
// 100% Offline-Ready & Unified with the Hextech Local Cache Engine.
// ============================================================================

function getLoreDDragonPatch() {
  return (typeof LOL_DATA !== 'undefined' && LOL_DATA.version) ? LOL_DATA.version : ((window.lolData && window.lolData.latestPatch) ? window.lolData.latestPatch : '16.20.1');
}

const LORE_REGIONS = [
  {
    id: "demacia",
    name: "Demacia",
    subtitle: "The Kingdom of Justice & Petricite",
    cover: "assets/covers/demacia.jpg",
    crest: "assets/icons/crests/demacia.png",
    capital: "The Great City of Demacia",
    ruler: "King Jarvan IV & The High Council",
    ideals: "Honor, Justice, Duty, Petricite Order",
    themeColor: "#5bc0be",
    overview: "Demacia is a law-abiding kingdom with a prestigious military history. Founded as a sanctuary from the horrors of the Rune Wars, its people prize justice, honor, and duty, building their grand white cities from magic-dampening petricite. While outwardly shining, Demacia has long wrestled with an internal conflict over the persecution of mages, ignited by the rebellion of Sylas of Dregbourn.",
    loreDetails: `
      <h3>The Sanctuary of Petricite</h3>
      <p>Centuries ago, refugees fleeing the cataclysms of the Rune Wars sought shelter within ancient petrified forests. Discovering that this white fossilized wood absorbed arcane energy like a sponge, they carved out a haven free from rogue sorcery. Over generations, petricite was mixed with ash and lime to build the soaring towers of Demacia.</p>
      <h3>The Mageseeker Conundrum & The Rebellion</h3>
      <p>For centuries, the Mageseeker Order hunted anyone exhibiting magical potential, forcing mages into hiding or imprisonment. The rebellion led by Sylas of Dregbourn shattered this brittle peace, forcing the young King Jarvan IV to confront the kingdom's deepest prejudices while defending the realm against hostile neighbors like Noxus.</p>
      <h3>The Dauntless Vanguard</h3>
      <p>Demacia's military is celebrated as the most disciplined fighting force in Valoran. Led by Sword-Captain Garen Crownguard, the Dauntless Vanguard stands ready to defend the kingdom's borders against all threats, armed with silverite armor and absolute martial discipline.</p>
    `,
    champions: ["Fiora", "Galio", "Garen", "JarvanIV", "Kayle", "Lucian", "Lux", "Morgana", "Poppy", "Quinn", "Shyvana", "Sona", "Sylas", "Vayne", "XinZhao"]
  },
  {
    id: "noxus",
    name: "Noxus",
    subtitle: "The Expansionist Empire of Strength",
    cover: "assets/covers/noxus.jpg",
    crest: "assets/icons/crests/noxus.png",
    capital: "The Immortal Bastion",
    ruler: "The Trifarix (Swain, Darius, The Faceless)",
    ideals: "Strength, Ambition, Meritocracy, Dominion",
    themeColor: "#e63946",
    overview: "Noxus is a brutal, expansionist empire where power reigns supreme. Unlike hereditary monarchies, anyone can rise to prestige and authority in Noxus regardless of birth, wealth, or background if they display the strength and cunning to claim it. Ruled by the Council of the Trifarix, Noxus wages relentless campaigns across Runeterra to forge a single unified world under their iron banner.",
    loreDetails: `
      <h3>The Immortal Bastion</h3>
      <p>At the center of Noxus stands the Immortal Bastion, a colossal megalith raised millennia ago by the ancient warlord Mordekaiser. Even after Mordekaiser's physical demise, the fortress became the black heart of the Noxian empire, whispering secrets of dark necromancy beneath its bedrock.</p>
      <h3>The Trifarix Doctrine</h3>
      <p>Following the overthrow of the tyrannical Boram Darkwill, Jericho Swain established the Council of Three—the Trifarix. Each leader embodies a cardinal principle of strength: Vision (Swain), Might (Darius, the Hand of Noxus), and Guile (The Faceless). Under this triumvirate, the empire operates not as a despot's playground, but as an unstoppable machine of conquest.</p>
      <h3>The Black Rose Syndicate</h3>
      <p>Beneath the militaristic surface of Noxus lurks the Black Rose, a secret society of aristocrats and shadow-sorcerers led by the ageless matron LeBlanc and the hemomancer Vladimir, pulling the strings of empire from the shadows.</p>
    `,
    champions: ["Ambessa", "Briar", "Cassiopeia", "Darius", "Draven", "Katarina", "Kled", "Leblanc", "Mel", "Mordekaiser", "Rell", "Riven", "Samira", "Sion", "Swain", "Talon", "Vladimir"]
  },
  {
    id: "ionia",
    name: "Ionia",
    subtitle: "The First Lands & Spirit Realm",
    cover: "assets/covers/ionia.jpg",
    crest: "assets/icons/crests/ionia.png",
    capital: "The Placidium of Navori",
    ruler: "The Elders, The Kinkou Order & Regional Monasteries",
    ideals: "Harmony, Spiritual Balance, Nature, Enlightenment",
    themeColor: "#e0aaff",
    overview: "Ionia is an archipelago of pristine natural beauty and unfathomable spiritual power, revered as The First Lands. Here, the boundary between the mortal realm and the Spirit Realm is paper-thin. For millennia, its monastic orders lived in peaceful equilibrium with nature until the brutal Noxian invasion shattered their pacifism, birthing radical militant factions and ancient guardians.",
    loreDetails: `
      <h3>The Crucible of the First Invasion</h3>
      <p>When the iron legions of Noxus landed on Ionian shores, they unleashed devastating chemical warfare crafted by Zaunite alchemists like Singed. In response, young Ionians like Irelia took up ancestral weapons, severing the hand of Jericho Swain at the Placidium and pushing the invaders back to the sea.</p>
      <h3>The Broken Equilibrium</h3>
      <p>The invasion permanently fractured Ionian society. While the Kinkou Order (led by Shen and formerly Akali) struggles to maintain neutrality and balance between realms, extremist factions like the Navori Brotherhood and Zed's Order of Shadow believe peace can only be secured through decisive, pre-emptive force.</p>
      <h3>The Spirit Blossom & Azakana</h3>
      <p>The trauma of war disturbed the Spirit Realm, causing parasitic minor demons known as Azakana to feed upon negative mortal emotions. Yone, resurrected with an Azakana mask fused to his face, now hunts these entities across the First Lands.</p>
    `,
    champions: ["Ahri", "Akali", "Hwei", "Irelia", "Ivern", "Jhin", "Karma", "Kayn", "Kennen", "LeeSin", "Lillia", "MasterYi", "MonkeyKing", "Rakan", "Sett", "Shen", "Syndra", "Varus", "Xayah", "Yasuo", "Yone", "Yunara", "Zed"]
  },
  {
    id: "freljord",
    name: "Freljord",
    subtitle: "The Harsh Frozen Realm of Demigods",
    cover: "assets/covers/freljord.jpg",
    crest: "assets/icons/crests/freljord.png",
    capital: "Rakelstake / Frostguard Citadel",
    ruler: "The Three Warmothers (Ashe, Sejuani, Lissandra)",
    ideals: "Survival, Tribal Honor, True Ice, Primal Strength",
    themeColor: "#00b4d8",
    overview: "The Freljord is a savage, bitterly cold tundra where only the relentless survive. Ancient demigods—Volibear, Ornn, and Anivia—roam the glaciers alongside fiercely divided human tribes. The future of the north hangs in a bitter three-way war between Ashe's unifying Avarosans, Sejuani's brutal Winter's Claw, and Lissandra's secretive Frostguard, who guard a cosmic secret beneath the ice.",
    loreDetails: `
      <h3>The Three Sisters & The Watchers</h3>
      <p>Millennia ago, three sisters—Avarosa, Serylda, and Lissandra—sought power to dominate the frozen waste. Lissandra struck a Faustian pact with the eldritch Watchers from the Void. When the Watchers crossed over, they threatened to obliterate reality, forcing Lissandra to betray her sisters and seal the colossal monstrosities in True Ice beneath the Howling Abyss.</p>
      <h3>True Ice & Iceborn Warriors</h3>
      <p>True Ice is an elemental miracle so frigid that touching it instantly flash-freezes ordinary mortals. Only Iceborn warriors possess the constitution to wield True Ice weapons. Warmother Ashe wields the enchanted bow of ancient Avarosa, seeking peace through alliance, while Sejuani rides the drüvask Bristle to cleanse the weak through fire and raiding.</p>
      <h3>The Demigods of the Hearth</h3>
      <p>Long before mortal tribes walked the snows, the demigod siblings Ornn (the Forge God), Volibear (the Relentless Storm), and Anivia (the Cryophoenix) shaped the glaciers, volcanic calderas, and howling blizzards of the north.</p>
    `,
    champions: ["Anivia", "Ashe", "Aurora", "Braum", "Gnar", "Gragas", "Lissandra", "Nunu", "Olaf", "Ornn", "Sejuani", "Trundle", "Tryndamere", "Udyr", "Volibear"]
  },
  {
    id: "piltover",
    name: "Piltover",
    subtitle: "The City of Progress & Hextech",
    cover: "assets/covers/piltover.jpg",
    crest: "assets/icons/crests/piltover.png",
    capital: "The High City of Piltover",
    ruler: "The Piltover Ruling Clans & Sheriff Caitlyn",
    ideals: "Innovation, Hextech Science, Commerce, Elegance",
    themeColor: "#ffd166",
    overview: "Perched upon the soaring sea cliffs overlooking the Sun Gates, Piltover is the cultural and commercial capital of Valoran. Renowned as the City of Progress, its elite merchant clans funded the breakthrough of Hextech—a revolutionary science that harnesses raw arcane magic into stable crystals, powering airships, weapons, and mechanical prosthetics.",
    loreDetails: `
      <h3>The Hextech Revolution</h3>
      <p>Pioneered by brilliant inventors like Jayce and Viktor, Hextech married arcane energy with mechanical clockwork. Devices once deemed impossible became commercial realities, transforming Piltover into an economic colossus that controls shipping lanes across the globe via the Sun Gates canal.</p>
      <h3>The Enforcers and the Gilded Law</h3>
      <p>Piltover's gleaming marble avenues exist alongside high social tensions with its sister city, Zaun. Enforcers under Sheriff Caitlyn and her enforcer partner Vi struggle to keep criminal syndicates and chem-barons from tearing down the gates dividing upper and lower cities.</p>
      <h3>The Aristocratic Clan Ferros</h3>
      <p>Behind the glittering academies and patents, ancient aristocratic houses like Clan Ferros—spearheaded by the cyborg operative Camille—operate in the shadows to protect the commercial monopoly of synthetic hex-crystals at all costs.</p>
    `,
    champions: ["Caitlyn", "Camille", "Ezreal", "Heimerdinger", "Jayce", "Orianna", "Seraphine", "Vi"]
  },
  {
    id: "zaun",
    name: "Zaun",
    subtitle: "The Undercity of Chemtech & Survival",
    cover: "assets/covers/zaun.jpg",
    crest: "assets/icons/crests/zaun.png",
    capital: "The Sump & Promenade",
    ruler: "Chem-Barons & Street Vigilantes",
    ideals: "Radical Ingenuity, Survival, Chemtech, Independence",
    themeColor: "#06d6a0",
    overview: "Deep in the polluted canyons beneath Piltover lies Zaun, a vibrant, chaotic undercity suffused with toxic chem-runoff and boundless ambition. Unfettered by Piltover's cautious regulations, Zaunite inventors, alchemists, and scavengers create radical technologies, bio-enhancements, and underground culture that thrives despite the hazardous Zaun Gray.",
    loreDetails: `
      <h3>The Zaun Gray & Chemtech</h3>
      <p>The industrial runoff from Piltover settles in the depths of Zaun as a suffocating smog known as the Zaun Gray. In response, Zaunites developed Chemtech—volatile chemical syntheses capable of fueling immense physical power, artificial organs, and corrosive weaponry.</p>
      <h3>The Firelights & Street Vigilantes</h3>
      <p>Zaun is home to paradoxical champions: the chaotic rebel Jinx, the time-bending boy savant Ekko with his Z-Drive and Firelights, the mutated predator Warwick, and the ruthless Chem-Baroness Renata Glasc. Despite perpetual danger, the people of Zaun possess an indomitable spirit of solidarity and resilience.</p>
      <h3>The Glorious Evolution</h3>
      <p>Tired of mortal frailties and bodily corruption, Viktor leads followers toward the Glorious Evolution, preaching that machine bodies free of emotional weakness are the true future of mankind.</p>
    `,
    champions: ["Blitzcrank", "DrMundo", "Ekko", "Janna", "Jinx", "Renata", "Singed", "Twitch", "Urgot", "Viktor", "Warwick", "Zac", "Zeri", "Ziggs"]
  },
  {
    id: "shurima",
    name: "Shurima",
    subtitle: "The Resurrected Sunborn Empire",
    cover: "assets/covers/shurima.jpg",
    crest: "assets/icons/crests/shurima.png",
    capital: "The Sun City of Nerimazeth",
    ruler: "Emperor Azir",
    ideals: "Celestial Ascendance, Sun Disc, Imperial Rebirth",
    themeColor: "#f4a261",
    overview: "Shurima was once a colossal empire that spanned across entire continents, ruled by god-warriors known as the Ascended. When the mortal emperor Azir was betrayed by his sorcerer Xerath at the pinnacle of his Ascension ritual, the Sun Disc collapsed, swallowing the empire beneath a sea of golden dunes. Now, after millennia buried in dust, Azir has risen, raising the Sun Disc once more.",
    loreDetails: `
      <h3>The Ascended God-Warriors</h3>
      <p>Through the celestial power of Mount Targon channeled into the golden Sun Disc, heroic mortals were transformed into towering, animal-headed god-warriors. These Sunborn possessed immense celestial power and near-immortality, fighting back horrors from the Void.</p>
      <h3>The Betrayal and Restoration</h3>
      <p>Consumed by envy, the slave-sorcerer Xerath sabotaged Azir's Ascension, causing an arcane meltdown that wiped Shurima off the map. Centuries later, the spilled royal blood of Sivir awakened Azir's tomb. Azir reclaimed the sands, raising the city of Shurima from the desert to herald a new golden age.</p>
      <h3>The Fractured Desert</h3>
      <p>While Azir seeks to restore the empire, nomadic desert tribes, the city-state of Nazumah led by K'Sante, and the feral Darkin pack-hound Naafiri all challenge the resurrection of absolute imperial rule.</p>
    `,
    champions: ["Akshan", "Amumu", "Azir", "KSante", "Naafiri", "Nasus", "Rammus", "Renekton", "Sivir", "Taliyah", "Xerath", "Zaahen"]
  },
  {
    id: "mount-targon",
    name: "Mount Targon",
    subtitle: "The Celestial Mountain of the Aspects",
    cover: "assets/covers/mount-targon.jpg",
    crest: "assets/icons/crests/mount-targon.png",
    capital: "The Peak of Targon",
    ruler: "The Celestial Aspects (Solari & Lunari)",
    ideals: "Cosmic Divinity, Faith, Ascension, Celestial Balance",
    themeColor: "#7209b7",
    overview: "Mount Targon is the most towering, perilous mountain in all of Runeterra. Bathed in cosmic starlight, only the most devout and iron-willed climbers survive the treacherous ascent to its storm-shrouded peak. Those who reach the summit are tested by celestial entities, sometimes returning as mortal avatars—Aspects—imbued with cosmic stellar authority.",
    loreDetails: `
      <h3>The Solari and the Lunari</h3>
      <p>The slopes of Targon have long been plagued by a holy schism between the sun-worshipping Solari (led by Leona) and the moon-revering Lunari (championed by Diana). While the Solari doctrine declared the moon a heretical darkness, Diana's awakening revealed that sun and moon were once dual facets of cosmic balance.</p>
      <h3>Pantheon: The Aspect of War</h3>
      <p>The mortal Atreus climbed Targon and was possessed by Pantheon, the celestial Aspect of War. When the Darkin Aatrox struck down Pantheon in battle, the god died, but Atreus survived. Now, Atreus wields the divine spear and shield with mortal defiance, defending mankind against both gods and demons.</p>
      <h3>The Starchild and Cosmic Protectors</h3>
      <p>Entities like Soraka descended from celestial realms, giving up immortality to heal mortal suffering, while Taric, the Aspect of the Protector, stands sentinel defending Runeterra's fragile life against cosmic annihilation.</p>
    `,
    champions: ["Aphelios", "Diana", "Leona", "Pantheon", "Soraka", "Taric", "Zoe"]
  },
  {
    id: "bilgewater",
    name: "Bilgewater",
    subtitle: "The Lawless Pirate Haven",
    cover: "assets/covers/bilgewater.jpg",
    crest: "assets/icons/crests/bilgewater.png",
    capital: "Slaughter Docks / The Bridge of Butchers",
    ruler: "Captain Sarah Miss Fortune",
    ideals: "Freedom, Fortune, Infamy, Sea Serpents",
    themeColor: "#2a9d8f",
    overview: "Bilgewater is a lawless port city nestled within the Blue Flame Islands. Home to sea monster hunters, corsairs, smuggler cartels, and fortune-seekers, it is a haven where anyone can forge a fresh identity or end up floating face-down in the harbor. The city thrives on the lucrative butchery of deep-sea leviathans and tribute to the Mother Serpent, Nagakabouros.",
    loreDetails: `
      <h3>The Fall of Gangplank</h3>
      <p>For decades, Bilgewater lived under the brutal boot of Reaver King Gangplank. That reign ended in fire when Sarah Fortune orchestrated the explosion of his flagship, the Dead Pool, seemingly killing Gangplank and seizing control of the archipelago. Gangplank survived, maimed and thirsting for bloody vengeance.</p>
      <h3>The Buhru & The Drowned Ones</h3>
      <p>The indigenous Buhru people worship Nagakabouros, the Great Kraken, guided by Truth Bearers like Illaoi. Yet the deep waters hide grim terrors: drowned harpooners like Pyke rise from the depths, marking names on a bloody, never-ending ledger of betrayal.</p>
      <h3>The Titan of the Depths</h3>
      <p>Sailors who fail to pay the tithe of Bilgewater to the ocean are dragged down to the seabed by Nautilus, the iron titan clad in an ancient diving suit who drags sunken ships into the eternal abyss.</p>
    `,
    champions: ["Gangplank", "Graves", "Illaoi", "MissFortune", "Nautilus", "Nilah", "Pyke", "TwistedFate"]
  },
  {
    id: "shadow-isles",
    name: "Shadow Isles",
    subtitle: "The Cursed Realm of the Black Mist",
    cover: "assets/covers/shadow-isles.jpg",
    crest: "assets/icons/crests/shadow-isles.png",
    capital: "The Ruined Citadel of Helia",
    ruler: "Viego, The Ruined King",
    ideals: "The Black Mist, Necromancy, Undying Tragedy, Ruination",
    themeColor: "#2ec4b6",
    overview: "Once celebrated as the Blessed Isles—a lush paradise of arcane wisdom and healing waters—the region was plunged into eternal nightmare by King Viego. Driven mad by grief over his poisoned queen Isolde, Viego submerged her corpse into the sacred waters, triggering the Ruination. Today, the Shadow Isles vomit forth the Black Mist, consuming living souls into undying torment.",
    loreDetails: `
      <h3>The Detonation of Helia</h3>
      <p>The clash between the tainted waters and ancient relics created a cataclysmic explosion of necromantic power. The waters turned to black poison, sunlight was extinguished, and every living creature on the archipelago was corrupted into restless specters bound to the Black Mist.</p>
      <h3>The Harrowing Across Oceans</h3>
      <p>Each season, the Black Mist drifts across the ocean in terrifying waves known as the Harrowing, descending upon Bilgewater and Valoran to drag mortal souls back into Viego's spectral dominion. Only the Sentinels of Light, armed with relic-stone weaponry, stand between Runeterra and total soul consumption.</p>
      <h3>The Resilient Spirits</h3>
      <p>Even in darkness, tragic heroes resist: Yorick, the last monk of the Brethren of the Dusk, wields holy water to guide spirits to rest, while Gwen, a living doll sewn by Queen Isolde, uses the Hallowed Mist to cut through Viego's malice.</p>
    `,
    champions: ["Elise", "Gwen", "Hecarim", "Kalista", "Karthus", "Maokai", "Thresh", "Vex", "Viego", "Yorick"]
  },
  {
    id: "void",
    name: "The Void",
    subtitle: "The Primordial Horror of Oblivion",
    cover: "assets/covers/void.jpg",
    crest: "assets/icons/crests/void.png",
    capital: "The Great Rift of Icathia",
    ruler: "The Watchers & Bel'Veth, Empress of the Void",
    ideals: "Consumption, Annihilation, Adaptation, The Quiet",
    themeColor: "#b5179e",
    overview: "The Void is an incomprehensible nothingness that existed before the universe was born. Awakened and agonized by the bright, noisy creation of reality, the ancient eldritch entities known as Watchers hunger to consume and dissolve all existence back into silent oblivion. Their incursions warp flesh and matter into horrifying predatory organisms.",
    loreDetails: `
      <h3>The Doom of Icathia</h3>
      <p>Centuries ago, the Shuriman vassal state of Icathia rebelled against their imperial masters. In desperation, Icathian sorcerers unsealed a subterranean rift to the Void, hoping to unleash a weapon that could destroy the Ascended. Instead, the Void erupted uncontrollably, swallowing Icathia whole and scarring the earth forever.</p>
      <h3>Bel'Veth and the Lavender Sea</h3>
      <p>While primal Voidborn like Cho'Gath, Kha'Zix, and Rek'Sai operate on predatory instinct, a new consciousness has coalesced: Bel'Veth. Formed from the swallowed memories of an entire city, Bel'Veth seeks to consume Runeterra and rebuild it into a twisted, lavender-hued reality of her own design.</p>
      <h3>The Void-Touched Survivors</h3>
      <p>Mortals caught in the rifts must fight for their humanity. Kai'Sa survived the subterranean dark by bonding with a living Void-symbiote carapace, while her father Kassadin walks the subterranean tunnels armed with Nether blades in a desperate quest for vengeance.</p>
    `,
    champions: ["Belveth", "Chogath", "Kaisa", "Kassadin", "Khazix", "KogMaw", "Malzahar", "RekSai", "Velkoz"]
  },
  {
    id: "ixtal",
    name: "Ixtal",
    subtitle: "The Ancient Elemental Enclave",
    cover: "assets/covers/ixtal.jpg",
    crest: "assets/icons/crests/ixtal.png",
    capital: "The Arcology of Ixaocan",
    ruler: "The Yun Tal & Empress Qiyana",
    ideals: "Elemental Mastery, Isolationism, Axiomata, Pride",
    themeColor: "#52b788",
    overview: "Nestled deep within the lush rainforests of eastern Valoran, Ixtal was one of the earliest civilizations to join the Shuriman Empire. Having mastered elemental sorcery known as the Axiomata, Ixtal survived the Void War and the Darkin slaughter by cloaking their arcologies in impenetrable illusions, hiding their existence from the outside world for millennia.",
    loreDetails: `
      <h3>The Axiomata of Elemental Magic</h3>
      <p>Ixtali scholars do not view magic as raw emotional energy; they treat it as an exact mathematical science. By understanding the geometric Axioms of earth, fire, water, and air, masters of the Yun Tal can manipulate tectonic plates, summon devastating monsoons, or carve fortresses out of mountain rock.</p>
      <h3>Qiyana's Ambition</h3>
      <p>While the ruling council clings to their doctrine of eternal isolation, the prodigy Qiyana seeks to overthrow her older sisters and lead Ixtal out of the shadows. Armed with her Ohmlatl ring-blade, she intends to bring the rest of Runeterra to its knees before Ixtal's elemental supremacy.</p>
      <h3>The Wild Jungle Guardians</h3>
      <p>Beyond the marble arcologies, primal guardians like Nidalee and the vastayan chameleon Neeko roam the wild canopies, defending ancient spirits and hidden springs from outer poachers and Noxian loggers.</p>
    `,
    champions: ["Malphite", "Milio", "Neeko", "Nidalee", "Qiyana", "Rengar", "Skarner", "Zyra"]
  },
  {
    id: "bandle-city",
    name: "Bandle City",
    subtitle: "The Elusive Spirit Realm of Yordles",
    cover: "assets/covers/bandle-city.jpg",
    crest: "assets/icons/crests/bandle-city.png",
    capital: "The Bandle Woods",
    ruler: "The Bandle Elders & Mayor",
    ideals: "Whimsy, Magic, Portals, Inquisitive Wonder",
    themeColor: "#ff99c8",
    overview: "Bandle City is a magical, elusive paradise hidden deep within the Spirit Realm. Home to the diminutive, furred, immortal race known as Yordles, the city defies the mundane laws of space and time. Senses are heightened, colors are incandescent, and invisible portals connect Bandle City to every corner of Runeterra.",
    loreDetails: `
      <h3>Yordle Glamour</h3>
      <p>When Yordles venture into the mortal world, they naturally emit an aura known as 'Glamour' that causes mortals to perceive them as eccentric, short humans rather than fuzzy spirit beings. However, beings of sharp intuition or magic can see through this playful guise.</p>
      <h3>Bandle Portals & Ways</h3>
      <p>Mystical doorways known as Bandleways crisscross Runeterra, hidden inside hollow trees, forgotten wells, or chalk markings on alley walls. These paths allow agile Yordles like Teemo, Tristana, and Corki to pop up across continents in the blink of an eye.</p>
      <h3>The Wandering Fae</h3>
      <p>From Lulu's whimsical polymorphs to Veigar's comically exaggerated evil sorcery, Yordles absorb the essences of the mortal cultures they encounter, reflecting them back with chaotic magic.</p>
    `,
    champions: ["Corki", "Lulu", "Rumble", "Teemo", "Tristana", "Veigar", "Yuumi"]
  },
  {
    id: "runeterra",
    name: "Runeterra",
    subtitle: "The Unbound Wanderers & Cosmic Powers",
    cover: "assets/covers/runeterra.jpg",
    crest: "assets/icons/crests/runeterra.png",
    capital: "Wandering across Continents and Seas",
    ruler: "Forces of Nature, World Runes, Cosmic Dragons & Primordial Demons",
    ideals: "Cosmic Balance, World Runes, Eternal Vigil, Free Wanderers",
    themeColor: "#4361ee",
    overview: "Not all champions align with a single city or flag. Across the valleys, oceans, and stars of Runeterra walk ancient nomads, primordial demons, fallen god-warriors, cosmic sentinels, and world-shaping avatars whose stories transcend borders.",
    loreDetails: `
      <h3>The Darkin Scourge</h3>
      <p>Once noble Sunborn god-warriors of Shurima, the Darkin were traumatized by the horrors of the Void War and turned their weapons against each other in a blood-soaked cataclysm. Ancient Targonians taught mortals how to seal the Darkin's consciousness forever inside their own weapons: Aatrox's greatsword, Rhaast's scythe, and Varus's bow.</p>
      <h3>Ryze and the World Runes</h3>
      <p>The ancient archmage Ryze roams the continent bearing a gargantuan magical scroll on his back. For centuries, he has hunted down the apocalyptic World Runes—the very instruments used to forge Runeterra—locking them away in a subterranean petricite vault before mortal greed triggers the final apocalypse.</p>
      <h3>The Ten Kings and Primordial Demons</h3>
      <p>Before mankind learned language, primordial entities fed upon mortal suffering. Fiddlesticks, the demon of fear, hunts in forgotten fields, while Nocturne stalks nightmares and Tahm Kench bargains for human despair along winding waterways.</p>
    `,
    champions: ["Aatrox", "Alistar", "Annie", "AurelionSol", "Bard", "Brand", "Evelynn", "Fiddlesticks", "Fizz", "Jax", "Kindred", "Locke", "Lucian", "Nami", "Nocturne", "Ryze", "Senna", "Shaco", "Smolder", "TahmKench", "Zilean"]
  }
];

const LORE_SAGAS = [
  {
    id: "darkin-war",
    title: "The Darkin War & The Fallen Sunborn",
    subtitle: "How the noble god-warriors of Shurima became the living scourges of Runeterra",
    era: "Ancient Epoch (~1500 BN)",
    readTime: "8 min read",
    cover: "assets/covers/shurima.jpg",
    tag: "Cosmic Tragedy",
    excerpt: "They were heroes who slew the monsters of the Void. But when their empire fell, the trauma within their minds broke them, turning god-warriors into demons of blood and flesh.",
    content: `
      <h3>Chapter I: The Golden Age of the Sunborn</h3>
      <p>Long before desert sands claimed Shurima, the empire was defended by the Sunborn—towering Ascended champions empowered by the celestial radiance of the great Sun Disc. Embodying cosmic ideals of justice, hope, and martial discipline, these demigods marched at the vanguard of Shuriman civilization. Chief among them was noble Aatrox, whose shimmering golden wings reflected the morning light, and warrior-queen Setaka, under whose command millions of mortals walked in prosperity.</p>
      
      <h3>Chapter II: The Horrors of the Icathian Breach</h3>
      <p>When the vassal state of Icathia rebelled, unleashing the cosmic nightmare of the Void onto Runeterra, the Sunborn were summoned to seal the rift. For centuries, the Ascended fought an unending, grinding war against eldritch abominations that dissolved physical matter and poisoned mortal minds. Though the god-warriors eventually halted the Void's advance and seared the great fissures shut, the psychological toll was catastrophic. Divine minds, never meant to witness the cold emptiness of the Void, were permanently fractured by horrors they could never unsee.</p>
      
      <h3>Chapter III: The Fall of Azir & The Great Anarchy</h3>
      <p>When Emperor Azir fell during his ill-fated Ascension and the capital was swallowed by the desert, the stabilizing pillar of the empire collapsed. Without an emperor to serve or the Void to fight, the surviving Sunborn descended into petty warlordism. Ancient rivalries festered into open conflict as god-warriors battled across Valoran and Shurima for the scraps of a dead world. Mortal civilizations were trampled beneath their colossal strides like ants underfoot.</p>
      
      <h3>Chapter IV: Forbidden Hemomancy & The Birth of the Darkin</h3>
      <p>Desperate for greater power to vanquish one another, the fallen Sunborn turned to the darkest sorceries. Led by ruthless warlords who studied the malleable nature of life, they mastered blood magic—fleshcrafting their divine forms into towering, nightmarish silhouettes adorned with horns, spiked armor, and weeping gore. Terrified mortals ceased calling them Sunborn, whispering a new and fearful name: <em>Darkin</em>, the Fallen Ones.</p>
      
      <h3>Chapter V: The Twilight Deception & The Cursed Blades</h3>
      <p>Realizing that the Darkin would inevitably extinguish all mortal life on Runeterra, the celestial Aspect of Twilight intervened. Teaching mortal sorcerers the secret art of trapping immortal celestial energy within physical vessels, the Aspect laid an ambush. Using blinding stellar light, the sorcerers ripped the Darkin's ethereal consciousness from their warped flesh, compressing their immortal souls into the very weapons they wielded in battle.</p>
      
      <h3>Chapter VI: The Suffocating Darkness & The Rage of Aatrox</h3>
      <p>Imprisoned inside cold steel, the Darkin were buried deep in subterranean vaults, forgotten temples, and mountain crevasses. Yet their consciousness never slept; they remained trapped in absolute, suffocating sensory deprivation for millennia. When foolish mortals discover and grasp these weapons today, beings like Aatrox, Rhaast, and Varus violently consume the host's body and soul. Driven mad by unending torment, Aatrox now seeks to usher in universal oblivion—believing that if he can annihilate every atom of creation, even the indestructible blade containing him will finally cease to exist.</p>
    `
  },
  {
    id: "rune-wars",
    title: "The Cataclysm of the Rune Wars",
    subtitle: "The apocalyptic arcane war that forged Demacia and shattered Valoran",
    era: "Dark Ages (~1000 BN)",
    readTime: "7 min read",
    cover: "assets/covers/demacia.jpg",
    tag: "World Cataclysm",
    excerpt: "Fragments of the raw creative energy that built Runeterra were uncovered by mortals. The resulting conflict split continents and reduced empires to ash.",
    content: `
      <h3>Chapter I: The Instruments of Creation</h3>
      <p>At the dawn of existence, celestial architects shaped the world using the World Runes—primordial shards pulsing with the raw, untamed magic of creation itself. When the continent of Valoran began to settle, these artifacts were hidden deep within the earth. For centuries, mortal civilizations flourished in blissful ignorance of the cosmic engines sleeping beneath their feet.</p>
      
      <h3>Chapter II: The Pandora's Box of Mortal Greed</h3>
      <p>Inevitably, ambitious prospectors and scholars unearthed fragments of these radiant stones. The realization of what they held sent shockwaves through every kingdom. A single rune possessed enough energy to level mountain ranges, incinerate invading armies, or turn fertile provinces into glass in an instant. What began as localized border skirmishes quickly escalated into a global arms race of apocalyptic proportions.</p>
      
      <h3>Chapter III: Continental Devastation</h3>
      <p>As sovereign nations hurled Rune-infused magic at one another, Runeterra convulsed. Entire tectonic plates cracked; inland seas boiled into choking superheated steam, and skies burned in hues of unnatural violet and crimson. Millions of innocent lives vanished in atomic-scale arcane detonations. Civilization regressed into primitive terror as warlords deployed World Runes simply to deny their enemies land and resources.</p>
      
      <h3>Chapter IV: The White Haven in the Petrified Forest</h3>
      <p>Fleeing the cataclysmic fallout, desperate refugees from western Valoran stumbled into an ancient, fossilized woodland. They discovered that the pale, petrified wood possessed a supernatural property: it absorbed magical energy like a sponge, shielding them from ambient arcane radiation. Grateful for this miraculous natural defense, they mixed petricite with ash and limestone to construct defensive barriers, laying the foundation stones of the kingdom of Demacia—a realm founded on absolute vigilance against unchecked sorcery.</p>
      
      <h3>Chapter V: Ryze's Tragic Lesson & The Solitary Oath</h3>
      <p>Meanwhile, the young mage Ryze traveled beside his esteemed master, Tyrus of Helia, attempting to broker peace between warring factions. But when Tyrus himself succumbed to the corrupting whisper of the World Runes, Ryze was forced to strike down his beloved mentor to prevent another apocalypse. Taking up Tyrus's scroll, Ryze swore a solemn oath to scour the ends of Runeterra, collect every remaining World Rune, and seal them away inside subterranean petricite vaults beneath the roots of the world—a solitary vigil he maintains to this very day.</p>
    `
  },
  {
    id: "the-ruination",
    title: "The Ruination & The Blessed Isles",
    subtitle: "A monarch's selfish grief that unleashed an eternity of Black Mist",
    era: "Medieval Epoch (~1000 AN)",
    readTime: "8 min read",
    cover: "assets/covers/shadow-isles.jpg",
    tag: "Gothic Horror",
    excerpt: "Driven insane by love, the young King Viego invaded the sacred Blessed Isles, turning paradise into an undying necromantic prison.",
    content: `
      <h3>Chapter I: The Sanctuary of Light and Knowledge</h3>
      <p>Centuries ago, far across the eastern ocean, lay the Blessed Isles—a breathtaking archipelago shielded from mortal eyes by protective enchantments. Here, scholars, mystics, and monastic orders collected the world's most dangerous artifacts, safeguarding knowledge for the betterment of Runeterra. At the center of the capital city of Helia flowed the Waters of Life, an ancient celestial spring that granted miraculous healing and eternal youth.</p>
      
      <h3>Chapter II: The Mad King of Camavor</h3>
      <p>Far to the east, the imperial realm of Camavor was ruled by King Viego, a youthful monarch whose vanity was eclipsed only by his obsessive adoration for his queen, Isolde. When an assassin's poisoned blade destined for Viego struck Isolde instead, the king's sanity splintered. As the poison slowly withered Isolde away, Viego emptied the royal treasury, dispatched exploratory fleets across the globe, and slaughtered physicians who failed to heal her.</p>
      
      <h3>Chapter III: The Assault on Helia</h3>
      <p>Learning of the Waters of Life, Viego marshaled Camavor's invincible Iron Order and sailed toward the Blessed Isles. When the scholars refused to disturb the dead, Viego ordered his general, Hecarim, to massacre the guardians and breach the sanctum. Led by the treacherous librarian Thresh, who despised his fellow monks, Viego marched into the subterranean vault where the Waters of Life shimmered in pristine purity.</p>
      
      <h3>Chapter IV: The Corrupted Resurrection</h3>
      <p>Lowering Isolde's decaying corpse into the consecrated spring, Viego awaited her loving embrace. But the sacred waters could not welcome death; the collision of pure life magic and rotting flesh triggered a violent metaphysical reaction. Isolde awoke as a screaming, agonized phantom. Horrified by what she had become, she seized Viego's own ancestral greatsword—the Blade of the Ruined King—and plunged it straight through his chest.</p>
      
      <h3>Chapter V: The Detonation of the Black Mist</h3>
      <p>The magical detonation that followed was catastrophic. The corrupted Waters of Life exploded outward, transforming into the suffocating Black Mist. Every living creature caught in the blast—scholars, monks, and invading Camavoran knights alike—died instantly, only to have their souls torn from the natural cycle of death and bound to the spectral fog as tormented, undying wraiths. Paradise was wiped from existence, leaving behind the nightmare archipelago known as the Shadow Isles.</p>
    `
  },
  {
    id: "icathia-void",
    title: "Where Icathia Once Stood",
    subtitle: "The tragic rebellion that opened the gates of the Void upon Runeterra",
    era: "Ancient Epoch (~2500 BN)",
    readTime: "8 min read",
    cover: "assets/covers/void.jpg",
    tag: "Eldritch Horror",
    excerpt: "Proud mages sought liberation from Shuriman servitude, unsealing a weapon they could not comprehend nor contain.",
    content: `
      <h3>Chapter I: The Pride of the Southern Coast</h3>
      <p>Icathia was an ancient, storied realm located along the southern shores of the Shuriman continent. Known for its distinct theological architecture, star-charts, and philosophical academies, the Icathians were fiercely proud of their lineage. Yet when the expanding golden empire of Shurima swept southward, Icathia was subjugated, forced to pay tribute and surrender its finest youths to Shurima's slave legions.</p>
      
      <h3>Chapter II: The Humiliation of the Mage-King</h3>
      <p>For generations, Icathian nobility petitioned Shuriman emperors for autonomy and an Ascended warrior of their own lineage. Every petition was rejected with haughty disdain; Shurima deemed Icathians genetically unworthy of the Sun Disc's divine blessing. The humiliation culminated when Icathia's beloved leader, Mage-King Axamuk, was murdered, igniting simmering rage among the governing council of elders.</p>
      
      <h3>Chapter III: The Whispering Fissure</h3>
      <p>In the subterranean ruins near the southern salt flats, Icathian miners uncovered a peculiar rift in the earth. The chasm pulsed with a deep, silent purple radiance and an unnatural chill that seemed to drain the warmth from the air. The council's head sorcerers believed they had found an ancient weapon of liberation—a force capable of obliterating Shurima's arrogant god-warriors and freeing Icathia forever.</p>
      
      <h3>Chapter IV: The Battle of the Salt Plains</h3>
      <p>When Shurima's grand imperial army marched to crush the rebellion, spearheaded by towering Ascended champions like Setaka and Horok, the Icathian defensive lines held their ground outside the capital. On the signal of the high priest, the mages broke the binding wards sealing the subterranean fissure. With triumphant cries, they called upon the void to swallow their oppressors.</p>
      
      <h3>Chapter V: The Swallowing of Reality & The Lone Sentinel</h3>
      <p>The triumph lasted only heartbeats. What emerged was not an ally, but the absolute hunger of the Void. The earth fractured open into an endless chasm that spat eldritch tendrils, dissolving metal, stone, and bone into gray dust. Monstrous Voidborn crawled out in countless hordes, devouring Shuriman and Icathian alike. In hours, Icathia's cities dissolved into nothingness. The only survivor of note was Saijax Cail-Rynx Kohari Icath’un—now known simply as Jax—who salvaged a single brazier of elemental fire from the ruined temple, swearing to wander the earth seeking warriors strong enough to face the encroaching dark.</p>
    `
  },
  {
    id: "fall-of-shurima",
    title: "The Fall of Ancient Shurima & Xerath's Betrayal",
    subtitle: "The golden empire erased in a blinding blast of solar greed",
    era: "Ancient Epoch (~2000 BN)",
    readTime: "8 min read",
    cover: "assets/covers/shurima.jpg",
    tag: "Imperial Betrayal",
    excerpt: "At the pinnacle of his Ascension ceremony, Emperor Azir was struck down by his closest advisor Xerath, collapsing the Sun Disc into dust.",
    content: `
      <h3>Chapter I: The Apex of Imperial Splendor</h3>
      <p>At its height, the Shuriman Empire stretched from the frozen borders of the north to the southern oceans. Its capital was an architectural marvel of gold, marble, and flowing water fed by ancient aquifers. Hovering high above the metropolis hung the Sun Disc, an enormous celestial lens that focused stellar energy to transform mortal champions into immortal Ascended god-warriors.</p>
      
      <h3>Chapter II: The Young Emperor and the Slave</h3>
      <p>Azir was an ambitious yet idealistic prince whose life was saved during an ambush by an unnamed slave boy. In gratitude, Azir gave the slave a name: Xerath, meaning 'one who shares'. The two grew up as brothers, studying ancient texts in secret. Azir promised Xerath that when he ascended the throne, he would abolish slavery across the empire and make Xerath a free man of noble rank.</p>
      
      <h3>Chapter III: The Poison of Impatience</h3>
      <p>Decades passed. Azir became emperor, but his political position was precarious, surrounded by treacherous high priests and aristocratic generals. To safeguard his plan, Azir kept his emancipation decree secret, intending to announce it during his own Ascension ceremony where his divine authority would be absolute. But Xerath, unaware of Azir's true intentions, grew bitter, believing his childhood friend had betrayed him and chosen imperial vanity over their shared vow.</p>
      
      <h3>Chapter IV: The Cataclysm on the Dais</h3>
      <p>On the day of the Ascension ceremony, millions gathered in the plaza beneath the blinding Sun Disc. As the celestial alignment converged and the stellar beam struck the golden dais, Azir turned to Xerath and publicly proclaimed the freedom of all slaves in Shurima. Xerath was stunned, but it was too late—his dark preparations were already in motion. Overwhelmed by decades of envy and blood magic, Xerath unleashed a devastating blast of arcane force, hurling Azir from the dais and stepping into the solar beam himself.</p>
      
      <h3>Chapter V: The Slagging of the Sun Disc</h3>
      <p>The celestial ritual was tailored for royal blood; Xerath's stolen ascension destabilized the stellar matrix. The Sun Disc shattered in a thermonuclear detonation of raw solar fire. A shockwave leveled the capital in seconds, disintegrating millions of citizens into ash and plunging the continent into dark chaos. Nasus and Renekton raced to the ruins, wrestling the berserk, disembodied entity Xerath into the subterranean Tomb of the Emperors, where Renekton sealed himself inside to hold the traitor at bay.</p>
    `
  },
  {
    id: "three-sisters",
    title: "The Legend of the Three Sisters & The Howling Abyss",
    subtitle: "The Faustian bargain in the ice that saved reality at the cost of eternity",
    era: "Mythic Era (~9000 BN)",
    readTime: "8 min read",
    cover: "assets/covers/freljord.jpg",
    tag: "Nordic Myth",
    excerpt: "Avarosa, Serylda, and Lissandra bargained with the Void. When the Watchers crossed over, only True Ice could seal the apocalypse.",
    content: `
      <h3>Chapter I: The Savage Dawn of the North</h3>
      <p>Before kingdoms were carved into Valoran, the Freljord was a primordial wasteland ruled by towering elemental demigods. Ornn forged mountain peaks in volcanic heat; Volibear carved rivers with lightning claws, and Anivia brought howling blizzards across the tundras. Mortals struggled to survive against monstrous beasts and freezing winds that could shatter bone.</p>
      
      <h3>Chapter II: The Three Sisters of the Ice</h3>
      <p>Among the mortal tribes arose three extraordinary sisters: Serylda the warrior, who spoke without fear; Avarosa the visionary, who sought understanding and peace; and Lissandra the seeker of secrets, who communed with the unseen spirits of the earth. When Lissandra lost her vision to the claws of a primal demigod, her sight turned inward toward the cold dark beneath the glaciers.</p>
      
      <h3>Chapter III: The Whispers of the Watchers</h3>
      <p>In the deepest subterranean chasms, Lissandra heard the whispers of the Watchers—colossal, eldritch entities from the Void who found the warmth, light, and consciousness of the material universe an agonizing torment. The Watchers offered the sisters immortality and supreme mastery over the elements in exchange for servitude and passage into the mortal realm. Lissandra accepted the pact on behalf of her sisters, becoming the first of the Iceborn.</p>
      
      <h3>Chapter IV: The Breach at the Howling Abyss</h3>
      <p>When the appointed hour arrived, the foundations of the north cracked open at the chasm known today as the Howling Abyss. The immense, cyclopean silhouettes of the Watchers began pulling themselves into reality, their very presence freezing time and warping physical law. Serylda and Avarosa rallied their Iceborn armies, realizing that the Watchers did not seek conquest, but the absolute annihilation of all creation.</p>
      
      <h3>Chapter V: The Ultimate Betrayal & The True Ice Prison</h3>
      <p>As the mortal armies were being slaughtered, Lissandra understood the horrific mistake she had made. Desperate to prevent total oblivion, she channeled the primordial cold of the earth, drawing upon the souls of her sisters, her armies, and the very land itself. She flash-froze the Watchers inside tombs of True Ice—ice so cold it can never melt. For nine thousand years, Lissandra has guarded the Frostguard Citadel, continually singing ancient incantations to suppress the melting of the ice, haunted by the memory of her murdered sisters.</p>
    `
  },
  {
    id: "noxian-invasion-ionia",
    title: "The Stand at the Placidium & The First Invasion of Ionia",
    subtitle: "When the pacifist First Lands were forced to remember how to bleed",
    era: "Modern Era (~984 AN)",
    readTime: "8 min read",
    cover: "assets/covers/ionia.jpg",
    tag: "Martial Epic",
    excerpt: "Noxian war galleons landed on Ionian shores, shattering millennia of spiritual harmony and giving rise to the Blade Dancer.",
    content: `
      <h3>Chapter I: The Mandate of the Black General</h3>
      <p>Under the paranoid, expansionist rule of Grand General Boram Darkwill, the Noxian war machine set its sights on the mystical archipelago of the First Lands. Seeking immortality and mystical artifacts to prolong Darkwill's life, Noxian iron dreadnoughts sailed across the eastern sea, carrying hundreds of thousands of seasoned legionnaires, war beasts, and siege engines.</p>
      
      <h3>Chapter II: The Desecration of the First Lands</h3>
      <p>Ionia had known peace for millennia. Governed by monastic orders, spiritual elders, and local provinces that lived in balance with nature, the people possessed no centralized standing army. When Noxian boots trampled sacred groves and butchered undefended villages, the elders preached pacifism, believing the spiritual balance of the land would naturally repel the invaders. Instead, Noxus deployed weaponized chemical fire created by the Zaunite alchemist Singed, melting ancient monasteries and choking sacred forests in poisonous bile.</p>
      
      <h3>Chapter III: The Encirclement of the Placidium</h3>
      <p>The crucible of the invasion occurred at the Placidium of Navori, one of the holiest spiritual sanctuaries in Ionia. Surrounded by seasoned Noxian shock troops led by General Jericho Swain, the trapped defenders were ordered to surrender unconditionally. Swain held aloft the shattered crest of the ancient Xan family, declaring that Ionian tradition was dead and the province belonged to Noxus.</p>
      
      <h3>Chapter IV: The Blade Dancer Awakens</h3>
      <p>Fourteen-year-old Irelia Xan refused to kneel. Summoning the sacred silks and ancestral dances taught to her by grandmother, she channeled the spirit of the land into the shards of her family's ceremonial crest. The shattered metal rose into the air, humming with celestial fury. Leaping into the center of the courtyard, Irelia danced through the Noxian ranks with peerless grace. In a blinding storm of floating steel, she decapitated Swain's personal guard and cleanly severed Swain's left arm, routing the terrified Noxian command.</p>
      
      <h3>Chapter V: The Permanent Fracture</h3>
      <p>Irelia's heroic stand sparked the resistance, inspiring Ionians across every province to take up arms and push the Noxian legions back to the coast. Yet the victory carried a devastating price: the innocence of the First Lands was destroyed forever. Militant factions like the Navori Brotherhood and Zed's Order of Shadow rejected the old ways of pacifism, declaring that only overwhelming violence could guarantee Ionian sovereignty.</p>
    `
  },
  {
    id: "demacian-mage-rebellion",
    title: "The Petricite Uprising: Sylas of Dregbourn",
    subtitle: "From the dungeons of the Mageseekers to the freezing rebellion in the north",
    era: "Current Era (~996 AN)",
    readTime: "8 min read",
    cover: "assets/covers/demacia.jpg",
    tag: "Revolution",
    excerpt: "Chained for fifteen years in dark dungeons, Sylas discovered the great secret of petricite: it does not destroy magic; it stores it.",
    content: `
      <h3>Chapter I: The Hound of the Mageseekers</h3>
      <p>Sylas of Dregbourn was born into Demacia's working class with an innate magical gift: the ability to perceive invisible flows of magic in living beings. Recognizing his utility, the Mageseeker Order conscripted young Sylas to hunt down unregistered mages among his own people. But when an encounter with a terrified magical girl turned violent, Sylas's conscience compelled him to shield her. In the resulting magical discharge, two Mageseekers were killed, and Sylas was condemned to life in Demacia's deepest dungeons.</p>
      
      <h3>Chapter II: Fifteen Years in the Dark</h3>
      <p>For fifteen agonizing years, Sylas was held in isolation beneath the capital, weighed down by heavy cuffs forged from raw petricite. While his captors believed the petrified wood suppressed and neutralized his powers, Sylas discovered a profound truth that Demacia's rulers had kept secret for centuries: petricite does not extinguish magical energy—it acts as an arcane sponge, absorbing and storing magic indefinitely.</p>
      
      <h3>Chapter III: The Visit of the Crownguard Daughter</h3>
      <p>Sylas's fortunes shifted when Luxanna Crownguard, the luminous daughter of Demacia's most prestigious noble house, began visiting his cell in secret. Struggling to hide her own burgeoning light magic, Lux sought Sylas's counsel. Over months, Sylas nurtured her confidence, subtly manipulating the compassionate girl into bringing him ancient manuscripts and historical texts that confirmed his petricite discoveries.</p>
      
      <h3>Chapter IV: The Execution Square</h3>
      <p>When the Mageseekers discovered Lux's secret visits, Sylas was sentenced to immediate public execution. Brought before the gallows in chains, Sylas waited for the opportune moment. When a desperate Luxanna rushed forward to plead for his life, Sylas reached out, his petricite shackles grazing her radiant skin. Absorbing her immense solar magic into his chains, Sylas shattered his bindings, vaporized the gallows in a blinding detonation, and slaughtered the Mageseeker council before fleeing the city.</p>
      
      <h3>Chapter V: The Winter War</h3>
      <p>Escaping into the frozen crags of the Freljord, Sylas rallied oppressed mages and forged an alliance with the ruthless Winter's Claw tribe. Armed with True Ice weapons and chains heavy with stolen magic, Sylas marches back upon the shining towers of Demacia, determined to tear down the royal dynasty and burn the petricite throne to ashes.</p>
    `
  },
  {
    id: "immortal-bastion",
    title: "The Iron Revenant & The Construction of the Immortal Bastion",
    subtitle: "How Sahn-Uzal conquered death itself to forge his eternal realm",
    era: "Dark Ages (~1050 BN)",
    readTime: "8 min read",
    cover: "assets/covers/noxus.jpg",
    tag: "Dark Necromancy",
    excerpt: "Finding no gods in the afterlife, the barbarian conqueror resolved to build his own kingdom out of mortal souls.",
    content: `
      <h3>Chapter I: Sahn-Uzal's Mortal Conquests</h3>
      <p>Centuries before Noxus was founded, the warlord Sahn-Uzal united the savage barbarian clans of eastern Valoran through sheer brutality. Convinced by tribal shamans that his conquests would earn him an eternal seat among the warrior gods in the great hall of bones, Sahn-Uzal slaughtered every tribe that opposed him, creating an empire forged in iron and blood.</p>
      
      <h3>Chapter II: The Great Disappointment of Death</h3>
      <p>When old age finally claimed him, Sahn-Uzal opened his spectral eyes expecting halls of glory, feasting, and divine recognition. Instead, he found only Mitna Rachnun—a vast, desolate wasteland of gray dust, silence, and fading spirits slowly dissolving into oblivion. There were no gods, no glorious halls, and no eternal reward. Rather than surrender to despair, Sahn-Uzal's wrath flared; if no kingdom awaited him in death, he would forge one himself.</p>
      
      <h3>Chapter III: The Whispering Ghost and the Iron Husk</h3>
      <p>Refusing to fade, Sahn-Uzal learned Ochnun, the primordial tongue of the dead. Reaching across the ethereal veil, he whispered promises of power to ambitious mortal sorcerers in the living world. The cultists performed a forbidden ritual, binding his furious soul into a colossal suit of dark iron plate. Rising from the summoning circle, Sahn-Uzal slaughtered his summoners and took a name that struck terror into the hearts of mortals: Mordekaiser.</p>
      
      <h3>Chapter IV: The Raising of the Immortal Bastion</h3>
      <p>With an army of dark wraiths, Mordekaiser marched upon central Valoran, subjugating every clan in his path. At the heart of his empire, he raised the Immortal Bastion—a titanic, brutalist megalith whose towers pierced the storm clouds. The foundations of the fortress were laid not with stone and mortar, but with the compacted souls of the vanquished, their agonizing screams mortared into the black bedrock.</p>
      
      <h3>Chapter V: LeBlanc's Treachery & The Long Waiting</h3>
      <p>Mordekaiser's reign seemed eternal until his inner circle, led by the sorceress LeBlanc and the secret cabal of the Black Rose, betrayed him. Severing his soul from his iron armor, they banished Mordekaiser back to the realm of death. Yet the conspirators failed to realize that Mordekaiser had planned for his demise all along. Returning to Mitna Rachnun, he spent the centuries reshaping the realm into a colossal citadel of iron, raising an invincible army of undead legionnaires who await his inevitable return to Runeterra.</p>
    `
  },
  {
    id: "burning-tides",
    title: "Burning Tides: The Fall and Rise of Bilgewater",
    subtitle: "Cannon fire, dead pools, and the bloody reckoning of Sarah Fortune",
    era: "Recent Era (~996 AN)",
    readTime: "7 min read",
    cover: "assets/covers/bilgewater.jpg",
    tag: "Pirate Vendetta",
    excerpt: "A revenge plotted for twenty years detonated in a single night of fire in Bilgewater harbor.",
    content: `
      <h3>Chapter I: The Iron Fist of the Reaver King</h3>
      <p>For decades, Bilgewater lived under the brutal dominion of Gangplank, the Reaver King. Operating from his heavily armed dreadnought, the <em>Dead Pool</em>, Gangplank controlled the slaughter docks, extortion rings, and shipping lanes with absolute ruthlessness. Anyone who challenged his authority was fed to the sea serpents or hanged from the harbor gallows as a warning to all.</p>
      
      <h3>Chapter II: The Gunsmith's Daughter</h3>
      <p>Sarah Fortune was just a child when Gangplank visited her mother's workshop, demanding custom pistols that no other pirate possessed. When her mother crafted the masterpieces, Gangplank murdered her with her own weapons and set fire to the workshop, shooting young Sarah in the chest and leaving her to burn in the ashes. Sarah survived, fueled by a solitary obsession: to take from Gangplank everything he had built before sending him into the cold sea.</p>
      
      <h3>Chapter III: The Heist of the Dead Pool</h3>
      <p>Twenty years later, Sarah Fortune had established herself as Bilgewater's deadliest and most respected bounty hunter. Setting her trap, she manipulated the card shark Twisted Fate and the outlaw Graves into stealing Gangplank's prized pocket watch from the heavily guarded warehouse docks. The ensuing brawl created the perfect distraction, luring Gangplank and his entire fleet into harbor formation.</p>
      
      <h3>Chapter IV: The Firestorm in the Harbor</h3>
      <p>With Gangplank aboard the Dead Pool to punish the thieves, Fortune triggered her masterstroke. Scores of shore-cannon batteries, secretly aimed and manned by her loyal crew, opened fire on the flagship. Loaded with explosive rounds, the cannonade tore the Dead Pool's powder magazine open. A cataclysmic pillar of flame engulfed the ship, severing Gangplank's arm and sending the flaming wreckage to the bottom of the bay.</p>
      
      <h3>Chapter V: Queen of the Slaughter Docks</h3>
      <p>With Gangplank declared dead, Fortune claimed the mantle of leadership over Bilgewater. Yet ruling the lawless city proved even harder than conquering it. Rival pirate captains erupted into open warfare, sea monster cults rose in rebellion, and the Harrowing of the Black Mist descended upon the docks. Deep in the Buhru temple of Nagakabouros, the high priestess Illaoi revived a maimed Gangplank, testing his soul and returning him to the shadows to reclaim his bloody crown.</p>
    `
  },
  {
    id: "hextech-revolution",
    title: "The Hextech Dawn & The Division of the Twin Cities",
    subtitle: "Arcane crystals, clockwork dreams, and the deepening canyon between Piltover and Zaun",
    era: "Modern Era (~980 AN)",
    readTime: "7 min read",
    cover: "assets/covers/piltover.jpg",
    tag: "Steampunk Sci-Fi",
    excerpt: "Taming raw magical crystals revolutionized commerce, but deepened the tragic divide between upper and lower cities.",
    content: `
      <h3>Chapter I: The Chokepoint of the Sun Gates</h3>
      <p>Perched upon the high sea cliffs overlooking the canal between Valoran and Shurima, the twin cities of Piltover and Zaun grew rich through maritime trade. The construction of the Sun Gates canal revolutionized global commerce, allowing merchant galleons to cross between oceans in days rather than months. Yet the wealth accumulated almost exclusively in the upper clifftops of Piltover, while the subterranean fissure of Zaun choked beneath industrial runoff and toxic smog known as the Zaun Gray.</p>
      
      <h3>Chapter II: The Arcane Breakthrough</h3>
      <p>The dawn of a new era arrived when the ambitious young scientist Jayce Giopara and his brilliant partner Viktor managed to stabilize primordial Shuriman brackern crystals. Merging raw magical energy with mechanical clockwork, they invented Hextech—a technology capable of powering massive Hexgates, industrial machinery, and advanced prosthetic enhancements without requiring innate sorcery.</p>
      
      <h3>Chapter III: The Split in Philosophy</h3>
      <p>While Piltover's merchant clans grew astronomically wealthy from Hextech patents and airship networks, the reality down in Zaun turned increasingly grim. Viktor envisioned utilizing Hextech to eradicate human suffering, sickness, and physical frailty through cybernetic augmentation—the Glorious Evolution. Jayce and the Piltover ruling council rejected Viktor's radical transhumanist experiments, fearing loss of human empathy and weaponization, ultimately casting Viktor out of the academy.</p>
      
      <h3>Chapter IV: Chemtech and Underworld Revolution</h3>
      <p>Denied access to clean Hextech, Zaunite chemists and chem-barons turned to toxic Chemtech, refining volatile pollutants into crude fuels and combat stimulants like Shimmer. In the neon-lit alleys below, street orphans and freedom fighters clashed with Piltover's militarized Enforcers. As the divide between the gilded towers above and the toxic fissures below reaches a breaking point, the stage is set for a catastrophic civil war between the sister cities.</p>
    `
  },
  {
    id: "aurelion-sol-binding",
    title: "The Celestial Binding of the Star Forger",
    subtitle: "How the arrogant Aspect pantheon tricked a celestial dragon with a crown of starlight",
    era: "Primordial Era (Before Recorded History)",
    readTime: "8 min read",
    cover: "assets/covers/mount-targon.jpg",
    tag: "Cosmic Majesty",
    excerpt: "He forged galaxies with a breath. Mortals gifted him a golden crown that turned out to be an agonizing celestial leash.",
    content: `
      <h3>Chapter I: The Celestial Architect</h3>
      <p>Long before mortal civilizations took root, Aurelion Sol danced through the cosmic void, breathing life into virgin galaxies, igniting burning suns, and weaving radiant constellations. In his eyes, the cosmos was a grand canvas of light and wonder, and mortal lives were no more significant than microscopic flecks of dust drifting past a roaring star.</p>
      
      <h3>Chapter II: The Arrival at Runeterra</h3>
      <p>Drawn by a peculiar spark of magic in a remote sector of the universe, Aurelion Sol arrived at the fledgling world of Runeterra. As his colossal, shimmering draconic form illuminated the night sky, the mortal sorcerers of Mount Targon fell to their knees in awe, singing hymns of devotion and declaring him the supreme architect of reality.</p>
      
      <h3>Chapter III: The Gift of Starlight</h3>
      <p>Flattered by their worship, Aurelion Sol descended toward the peaks of Mount Targon. The mortal leaders presented him with a magnificent circlet woven from stellar radiance and celestial magic—a token of eternal fealty from the children of Targon. Arrogantly assuming that mortals were merely offering homage to his undeniable grandeur, the dragon allowed the crown to be placed upon his brow.</p>
      
      <h3>Chapter IV: The Agonizing Leash</h3>
      <p>The moment the circlet touched his horns, the trap snapped shut. The crown was not a gift, but an insidious celestial shackle devised by the Aspects of Targon. The circlet tapped directly into his cosmic essence; whenever Aurelion Sol attempted to defy the Aspects' commands, the crown unleashed agony through his soul, while simultaneously snuffing out a distant star of his own creation. Bound to serve their petty whims, the Star Forger was forced to fight Targon's wars and incinerate encroaching Void rifts across the world.</p>
      
      <h3>Chapter V: The Fading Threads of the Crown</h3>
      <p>For thousands of years, the Star Forger has obeyed in simmering rage, forced to watch mortal empires rise and fall beneath his chained gaze. But time erodes all things. With the celestial pantheon fractured by cosmic conflicts and the magic of Mount Targon weakening, Aurelion Sol can feel the crown's enchantments beginning to unravel. With cold, patient fury, the dragon awaits the day the final binding shatters—when his blazing wrath will cleanse Mount Targon and Runeterra from the cosmos forever.</p>
    `
  },
  {
    id: "lavender-sea",
    title: "The Lavender Sea: The Emergence of Empress Bel'Veth",
    subtitle: "A new god born from the consumed memories of an entire civilization",
    era: "Current Era (~999 AN)",
    readTime: "8 min read",
    cover: "assets/covers/void.jpg",
    tag: "Eldritch Rebirth",
    excerpt: "Unlike the mindless beasts of the Void, she does not seek nothingness\u2014she seeks to remake reality in her lavender image.",
    content: `
      <h3>Chapter I: The Mindless Incursions</h3>
      <p>For thousands of years, the incursions of the Void were characterized by mindless, ravenous consumption. Voidborn like Cho'Gath, Kog'Maw, and Rek'Sai crawled through tears in reality, devouring whatever crossed their paths to fuel their physical mass, guided solely by the ancient Watchers' primal desire to erase light, warmth, and consciousness from existence.</p>
      
      <h3>Chapter II: The Swallowing of the Port of Belveth</h3>
      <p>That mindless dynamic changed forever when a massive Void fissure erupted beneath the magnificent southern coastal city of Belveth. The entire metropolis—its grand towers, trade guilds, libraries, and millions of living citizens—was swallowed whole into the dark abyss. But instead of simply dissolving into nothingness, the devoured matter coalesced, absorbing the memories, histories, emotions, and intellect of an entire culture.</p>
      
      <h3>Chapter III: The Birth of the Empress</h3>
      <p>From this vast amalgam of digested mortal civilization, a singular sovereign consciousness was born: Bel'Veth, the Empress of the Void. Manifesting in the physical guise of a majestic, winged manta-ray crowned with a serene, human-like face, Bel'Veth possessed something no Voidborn had ever held before: philosophical ambition, eloquence, and absolute strategic genius.</p>
      
      <h3>Chapter IV: The Lavender Sea</h3>
      <p>Bel'Veth rejected the ancient dogma of the Watchers. Where the Watchers sought to return the universe to silent, empty nothingness, Bel'Veth resolved to remake reality in her own image. Beneath the southern sands of Shurima, she raised the Lavender Sea—a terrifying subterranean realm where coral-like architecture formed of living flesh and calcified bone stretches as far as the eye can see, populated by swarms of obedient Void remora.</p>
      
      <h3>Chapter V: The Ultimatum to Reality</h3>
      <p>Confronting Kai'Sa in the depths of the Lavender Sea, Bel'Veth revealed the terrifying truth: the Watchers are awakening beneath the True Ice of the Freljord, and if they rise, all of creation will be extinguished. Bel'Veth offered Runeterra a chilling bargain: destroy the Watchers on her behalf, or be devoured by her legions. In either case, the Empress of the Void intends to swallow Runeterra whole, forging an eternal, lavender reality under her divine dominion.</p>
    `
  },
  {
    id: "kinkou-shadow-schism",
    title: "The Shadow Schism & The Fall of the Kinkou",
    subtitle: "When brothers in spirit became mortal enemies in the dark",
    era: "Modern Era (~985 AN)",
    readTime: "8 min read",
    cover: "assets/covers/ionia.jpg",
    tag: "Martial Tragedy",
    excerpt: "Zed sought power to defend his homeland from Noxian slaughter; Shen chose to uphold the neutral balance of realms.",
    content: `
      <h3>Chapter I: Brothers of the First Lands</h3>
      <p>Within the sacred walls of the Kinkou monastery, two young apprentices trained under the watchful guidance of Great Master Kusho, the Eye of Twilight. Shen, Kusho's biological son, embodied unyielding emotional discipline and spiritual duty. Alongside him was Zed, a brilliant orphan whose martial mastery equaled Shen's in every sparring match. The two were closer than brothers, bonded by mutual respect and devotion to the order.</p>
      
      <h3>Chapter II: The Eyeless Path of Neutrality</h3>
      <p>The Kinkou were bound to the sacred mandate of the Three Paths: Pruning the Tree, Watching the Stars, and Coursing the Sun. Their sworn duty was not to protect mortal lives or fight political wars, but to maintain absolute equilibrium between the material world and the Spirit Realm. To the Kinkou, human suffering and joy were equally transient waves in the eternal ocean of existence.</p>
      
      <h3>Chapter III: The Crucible of the Noxian Invasion</h3>
      <p>When the iron legions of Noxus invaded Ionia, butchering villages and burning sacred groves, Zed pleaded with Master Kusho to intervene and lead the Kinkou in defense of their people. Kusho adamantly refused, citing the sacred principle of neutral balance. As atrocities mounted across Navori, Zed's grief and resentment boiled over; he could not stand by and watch his homeland bleed while the order meditated in peaceful isolation.</p>
      
      <h3>Chapter IV: The Forbidden Box of Tears</h3>
      <p>Driven by desperation, Zed breached the temple's deepest subterranean vault and opened the forbidden, lacquered Box of Shadows. Black ethereal energy surged into his soul, teaching him the forgotten art of shadow magic. Returning to Master Kusho, Zed offered to teach the shadow arts to the order to defeat Noxus. When Kusho demanded his banishment, Zed entered the inner sanctum alone. A scream echoed through the temple courtyard, and Zed emerged holding a bloodied blade and Kusho's severed head.</p>
      
      <h3>Chapter V: The Bitter Shadow War</h3>
      <p>Zed led his defectors to establish the Order of Shadow, dedicated to militaristic defense of Ionia through assassination and decisive pre-emptive violence. Shen, burdened by the tragic death of his father, inherited the title of Eye of Twilight, determined to rebuild the shattered Kinkou Order. Though years have passed, the two former brothers remain locked in an eternal ideological war for the soul of the First Lands.</p>
    `
  },
  {
    id: "sentinels-of-light",
    title: "The Sentinels of Light & The Reckoning of Camavor",
    subtitle: "The global battle to seal King Viego and save the souls of Runeterra",
    era: "Current Era (~998 AN)",
    readTime: "8 min read",
    cover: "assets/covers/shadow-isles.jpg",
    tag: "Heroic Climax",
    excerpt: "Lucian and Senna rallied champions across all continents to end the Ruined King's millennia-long nightmare.",
    content: `
      <h3>Chapter I: The Ancient Relic Hunters</h3>
      <p>For centuries following the Ruination of the Blessed Isles, a secret monastic brotherhood known as the Sentinels of Light stood as humanity's shield against the Harrowing. Armed with holy relic-stone weapons forged from sacred light, the Sentinels traveled across Runeterra, hunting spectral wraiths and preventing the Black Mist from encroaching upon the mainland.</p>
      
      <h3>Chapter II: The Awakening of the Ruined King</h3>
      <p>When Senna was miraculously freed from the spectral lantern of Thresh, she returned to life carrying a radiant fragment of Queen Isolde's soul. Detecting his lost bride's essence echoing across the seas, King Viego awakened from his thousand-year slumber in the heart of the Shadow Isles. Determined to resurrect Isolde at any cost, Viego unleashed the Great Harrowing across all continents of Runeterra.</p>
      
      <h3>Chapter III: The Fall of Continents</h3>
      <p>The Black Mist rolled over the globe with apocalyptic speed. From the petricite towers of Demacia to the dunes of Shurima and the bustling ports of Bilgewater, sovereign kingdoms fell. Champions and leaders—including Pantheon, Karma, and Shyvana—were possessed by the Mist, twisted into ruined wraiths serving Viego's will. Lucian and Senna realized their small cell could not stop the monarch alone.</p>
      
      <h3>Chapter IV: The Unlikely Vanguard</h3>
      <p>Traveling aboard ancient Sentinel way-stones, Lucian and Senna recruited an alliance of warriors across the globe: the vengeful monster hunter Vayne, the fearless outlaw Graves, the Shuriman rogue Akshan, and the living doll Gwen, whose sacred Hallowed Mist could push back Viego's corruption. Together, the disparate champions prepared for a desperate counterattack in the heart of Viego's ancient seat of power.</p>
      
      <h3>Chapter V: The Reckoning of Camavor</h3>
      <p>The final confrontation erupted within the sunken ruins of Camavor. As Viego united the final fragments of Isolde's soul, Isolde herself rejected him, condemning his selfish obsession that had drowned millions in agony. With Gwen's scissors severing Viego's magical tether and Akshan firing the ancient relic weapon known as the Absolver, Viego was stripped of his spectral power. Imprisoned in magical stasis within the sacred wards of Helia, the Ruined King was sealed away, ending the Harrowing and bringing peaceful rest to the long-suffering spirits of the Isles.</p>
    `
  }
];

const LORE_TIMELINE_DATA = [
  {
    era: "Cosmic Dawn",
    time: "Before Recorded History",
    title: "The Celestial Genesis & The Star Forger",
    desc: "Aurelion Sol dances through the cosmic void, weaving constellations and birthing burning suns. In the frozen silence outside reality, the eldritch Watchers awaken in agony at the light and vibration of creation."
  },
  {
    era: "Mythic Era",
    time: "~9000 Before Noxus (BN)",
    title: "The Three Sisters & The Howling Abyss",
    desc: "Ornn, Volibear, and Anivia forge the Freljord. Lissandra strikes a Faustian pact with the Watchers. When the monstrosities manifest, Lissandra sacrifices her sisters to seal the Watchers in True Ice beneath the Howling Abyss."
  },
  {
    era: "Golden Dawn of Shurima",
    time: "~5000 BN",
    title: "The Construction of the Sun Disc",
    desc: "Targonian celestial emissaries teach ancient Shurimans how to channel stellar power. The golden Sun Disc is raised, transforming mortal heroes into immortal animal-headed Ascended god-warriors."
  },
  {
    era: "The Void Incursion",
    time: "~2500 BN",
    title: "The Cataclysm of Icathia",
    desc: "Rebelling against Shuriman subjugation, Icathian sorcerers break the subterranean wards. The Void erupts, devouring Icathia. The Ascended army stems the tide, but the minds of the god-warriors are scarred forever."
  },
  {
    era: "Fall of the Golden Empire",
    time: "~2000 BN",
    title: "Xerath's Betrayal & The Meltdown",
    desc: "At the moment of Emperor Azir's Ascension, the slave-sorcerer Xerath strikes him down. The Sun Disc implodes, obliterating the capital and burying Shurima beneath golden dunes."
  },
  {
    era: "The Darkin Slaughter",
    time: "~1500 BN",
    title: "The Darkin War & The Living Weapons",
    desc: "Leaderless Ascended twist celestial magic into blood sorcery, waging continental civil war. Mortals, guided by the Aspect of Twilight, bind the immortal souls of the Darkin inside their own weapons."
  },
  {
    era: "The Iron Empire",
    time: "~1050 BN",
    title: "Mordekaiser & The Immortal Bastion",
    desc: "The resurrected warlord Mordekaiser conquers Valoran and builds the colossal Immortal Bastion from mortal souls. LeBlanc and the Black Rose betray him, banishing his spirit back to the death realm."
  },
  {
    era: "The Arcane Cataclysm",
    time: "~1000 BN to ~500 BN",
    title: "The Rune Wars & Demacia's Foundation",
    desc: "Mortal nations wage apocalyptic war with World Runes, splitting continents. Refugees fleeing the arcane fallout settle in petrified forests, founding Demacia. Ryze begins his eternal search for the Runes."
  },
  {
    era: "Year Zero",
    time: "Year 0 (AN - After Noxus)",
    title: "The Founding of the Noxian Empire",
    desc: "The Noxii barbarian tribes band together, fortifying their settlement around the Immortal Bastion and founding the expansionist empire of Noxus upon the doctrine of martial strength."
  },
  {
    era: "Gothic Cataclysm",
    time: "~1000 AN",
    title: "The Ruination of the Blessed Isles",
    desc: "King Viego of Camavor submerges his deceased queen Isolde into the sacred Waters of Life. The corruption triggers the Ruination, extinguishing sunlight and creating the Shadow Isles and the Black Mist."
  },
  {
    era: "Commercial Awakening",
    time: "~772 AN",
    title: "The Sun Gates & The Split of Twin Cities",
    desc: "A colossal explosion during canal excavations creates the Sun Gates shipping route, simultaneously splitting the prosperous cliffs of Piltover from the toxic fissure of Zaun."
  },
  {
    era: "Martial Crucible",
    time: "~984 AN",
    title: "The First Noxian Invasion of Ionia",
    desc: "Boram Darkwill invades the First Lands. Fourteen-year-old Irelia severs General Swain's arm at the Placidium of Navori, repelling the invaders but permanently shattering Ionia's pacifism."
  },
  {
    era: "Imperial Revolution",
    time: "~989 AN",
    title: "Swain's Coup & The Council of the Trifarix",
    desc: "Swain bonds with the demon of secrets Raum, executes the mad Emperor Darkwill alongside Darius, and establishes the Council of the Trifarix to lead Noxus through Vision, Might, and Guile."
  },
  {
    era: "Modern Rebirths",
    time: "~996 AN to ~998 AN",
    title: "The Sun Reborn, Sylas's Uprising & The Ruined King",
    desc: "Sivir's spilled blood awakens Azir, raising Shurima from the sand. Sylas shatters his chains in Demacia. Miss Fortune destroys Gangplank's flagship. Viego awakens and is defeated by the Sentinels."
  },
  {
    era: "The New Horizon",
    time: "Year 999 AN to Present Day",
    title: "The Lavender Sea & The Looming Wars",
    desc: "Bel'Veth manifests in the southern desert, seeking to devour reality. Swain prepares Noxus for Mordekaiser's return, while Piltover and Zaun teeter on the brink of hextech and chemtech warfare."
  }
];

const LORE_RIVALRIES_DATA = [
  // Nemeses & Blood Feuds
  {
    type: "nemesis",
    p1: "Aatrox", p2: "Pantheon",
    tag: "God Killer vs Mortal Defiance",
    desc: "Aatrox drove his greatsword through the celestial Aspect of War, killing a god. Atreus, the mortal host who survived, now wields Pantheon's spear with furious mortal will, swearing to shatter the Darkin blade forever."
  },
  {
    type: "nemesis",
    p1: "Azir", p2: "Xerath",
    tag: "The Emperor vs The Betrayer",
    desc: "Childhood friends separated by slavery and imperial pride. Xerath sabotaged Azir's Ascension ritual and obliterated Shurima. Now both reborn as cosmic gods, their magical war decides the desert's fate."
  },
  {
    type: "nemesis",
    p1: "Jinx", p2: "Vi",
    tag: "Shattered Sisterhood",
    desc: "Orphaned sisters torn apart in the undercity of Zaun. Vi joined Sheriff Caitlyn to protect the cities with hextech gauntlets, while Jinx embraces maniacal chaos with customized firearms, taunting her sister at every turn."
  },
  {
    type: "nemesis",
    p1: "Zed", p2: "Shen",
    tag: "Order of Shadow vs Eye of Twilight",
    desc: "Raised as brothers within the Kinkou monastery. Zed sacrificed honor to master forbidden shadows to fight Noxus, while Shen assumed his murdered father's mantle to preserve sacred spiritual equilibrium."
  },
  {
    type: "nemesis",
    p1: "Lucian", p2: "Thresh",
    tag: "Soul Purifier vs Chain Warden",
    desc: "For years, Lucian hunted Thresh across Valoran to avenge Senna's imprisonment inside the Chain Warden's horrifying lantern, culminating in Senna's rebirth and the ultimate defeat of the Ruined King."
  },
  {
    type: "nemesis",
    p1: "Rengar", p2: "Khazix",
    tag: "The Apex Hunter vs The Void Predator",
    desc: "The ultimate duel between hunter and adaptation. In their first brutal clash in the Shuriman jungle, Kha'Zix took Rengar's left eye, while Rengar tasted true prey. They hunt each other across continents for the ultimate trophy."
  },
  {
    type: "nemesis",
    p1: "Diana", p2: "Leona",
    tag: "Radiant Dawn vs Scorn of the Moon",
    desc: "Born into the dogmatic Solari faith, their deep bond was severed when Diana discovered the heretical Lunari temple. Blessed as the living avatars of Sun and Moon, their tragic duel mirrors the cosmic struggle of Mount Targon."
  },
  {
    type: "nemesis",
    p1: "Kayle", p2: "Morgana",
    tag: "Twin Aspects: Retribution vs Mercy",
    desc: "Twin daughters of the Aspect of Justice. Kayle embraced rigid, emotionless retribution, while Morgana bound her wings to walk alongside flawed mortals in mercy. Their legendary sword duel split Demacia's foundation."
  },
  {
    type: "nemesis",
    p1: "Ashe", p2: "Sejuani",
    tag: "Warmothers' Feud: Peace vs Fire",
    desc: "Childhood oath-sisters whose philosophies split the Freljord. Ashe seeks to unite the fractured tribes through diplomatic alliances and True Ice peace, while Sejuani believes mercy breeds weakness, leading the Winter's Claw in brutal raids."
  },
  {
    type: "nemesis",
    p1: "Jayce", p2: "Viktor",
    tag: "Hextech Progress vs Glorious Evolution",
    desc: "Former partners in scientific discovery whose dreams divided an empire. Jayce champions human elegance and commercial innovation in Piltover, while Viktor seeks to eliminate human disease and emotional weakness with mechanical bodies."
  },
  {
    type: "nemesis",
    p1: "Yasuo", p2: "Yone",
    tag: "The Unforgiven vs The Unforgotten",
    desc: "Brothers whose duel was engineered by tragic misunderstandings during the Noxian invasion. Yone fell to Yasuo's wind technique, only to return from the spirit realm hunting Azakana alongside his grief-stricken brother."
  },
  {
    type: "nemesis",
    p1: "Renekton", p2: "Nasus",
    tag: "The Butcher vs The Curator",
    desc: "Brothers and Ascended heroes of ancient Shurima. Renekton sacrificed himself by sealing himself in the tomb alongside Xerath. Centuries of dark whispers shattered Renekton's mind, convincing him that Nasus betrayed him to the dark."
  },
  {
    type: "nemesis",
    p1: "Warwick", p2: "Singed",
    tag: "The Chimera vs The Alchemist",
    desc: "In his grim laboratory, Singed mutilated a former Zaunite criminal through vivisection and chemtech grafts, transmuting him into the feral wolf predator Warwick, whose fractured memories scream for blood."
  },
  {
    type: "nemesis",
    p1: "Kassadin", p2: "Malzahar",
    tag: "The Vengeful Father vs The Prophet",
    desc: "When Malzahar sacrificed Kassadin's family and city to the Void incursion, Kassadin donned forbidden nether-relics and stepped into the darkness, swearing to execute the Void Prophet with his arcane blade."
  },
  {
    type: "nemesis",
    p1: "MissFortune", p2: "Gangplank",
    tag: "Revenge on the Dead Pool",
    desc: "Gangplank murdered Sarah Fortune's family when she was a child. Sarah spent twenty years planning retribution, blowing Gangplank's flagship out of the water and seizing control of the Bilgewater harbor."
  },
  {
    type: "nemesis",
    p1: "Swain", p2: "Leblanc",
    tag: "The Trifarix vs The Black Rose",
    desc: "A battle for the soul of the Noxian empire. Swain commands the military might of the legions through his demon of secrets Raum, while the ageless deceiver LeBlanc manipulates aristocrats and politics from dark chambers."
  },
  {
    type: "nemesis",
    p1: "Mordekaiser", p2: "Leblanc",
    tag: "The Iron Lord's Awaited Vengeance",
    desc: "LeBlanc orchestrated Mordekaiser's betrayal a millennium ago to steal the Immortal Bastion. In Mitna Rachnun, Mordekaiser prepares his undead legions, knowing that the Black Rose cannot prevent his resurrection."
  },
  {
    type: "nemesis",
    p1: "Sylas", p2: "JarvanIV",
    tag: "The Rebel Mage vs The Petricite King",
    desc: "Sylas seeks to burn the Demacian throne and execute the Crownguards to liberate all mages. Jarvan IV, mourning his father's murder, is driven to defend his kingdom against the chaos of Sylas's revolution."
  },

  // Alliances & Canonical Bonds
  {
    type: "alliance",
    p1: "Xayah", p2: "Rakan",
    tag: "The Rebel & The Charmer",
    desc: "Wild, inseparable vastayan lovers fighting to reclaim the ancient wild magic of the First Lands from mortal settlements. Xayah provides razor-sharp tactical lethality, while Rakan dances with dazzling, protective charm."
  },
  {
    type: "alliance",
    p1: "Braum", p2: "Nunu",
    tag: "The Gentle Giants of the North",
    desc: "The legendary hero of the Freljord with his indestructible vault door shield watches over young Nunu and his magical yeti Willump, inspiring the boy to believe in true heroism, hot goat milk, and epic adventures."
  },
  {
    type: "alliance",
    p1: "Graves", p2: "TwistedFate",
    tag: "Partners in Crime & Rogues",
    desc: "Runeterra's most notorious outlaw duo. After years of prison escapes, shootouts, and card tricks from Bilgewater to Piltover, Malcolm Graves and Tobias Felix remain an invincible pair of loyal scoundrels."
  },
  {
    type: "alliance",
    p1: "Caitlyn", p2: "Vi",
    tag: "The Sheriff and Her Enforcer",
    desc: "An unlikely partnership that keeps the peace across Piltover and Zaun. Caitlyn provides peerless investigative deduction and rifle marksmanship, while Vi breaks through doors and syndicate heavies with atlas gauntlets."
  },
  {
    type: "alliance",
    p1: "Lux", p2: "Galio",
    tag: "Light and The Colossus",
    desc: "When Luxanna Crownguard visited the petricite colossus Galio in the Demacian courtyard, her radiant magic awakened the giant from centuries of stone slumber. In secret, the giant colossus and the young mage share deep friendship."
  },
  {
    type: "alliance",
    p1: "Darius", p2: "Draven",
    tag: "The Hand & The Executioner",
    desc: "Orphaned brothers who fought their way up from the gutter to the pinnacle of Noxian power. Darius commands the legendary Trifarian Legion on the battlefront, while Draven basks in the adoring cheers of the gladiatorial arenas."
  },
  {
    type: "alliance",
    p1: "Ekko", p2: "Zeri",
    tag: "The Sparks of Zaun",
    desc: "Young protectors of Zaun who fight for the community against corrupt Chem-Barons. Ekko controls seconds of time with his Z-Drive, while Zeri channels living electricity, fighting side-by-side with genuine compassion."
  },
  {
    type: "alliance",
    p1: "Taric", p2: "Pantheon",
    tag: "Brothers in Mountain Trial",
    desc: "Both climbed the perilous peaks of Mount Targon seeking redemption and purpose. Taric became the celestial Shield of Valoran, defending the mortal Atreus as he wields Pantheon's spear to protect mankind."
  },
  {
    type: "alliance",
    p1: "Lucian", p2: "Senna",
    tag: "Eternal Sentinels of Light",
    desc: "Bound by wedding vows and holy relic-stone pistols. Even death and Thresh's lantern could not extinguish their bond. Reunited as Sentinels, they protect humanity from the horrors of the Black Mist."
  },
  {
    type: "alliance",
    p1: "Kindred", p2: "Kindred",
    tag: "Lamb and Wolf",
    desc: "The dual avatar of death across Runeterra. Lamb offers a quick, peaceful arrow to those who accept their passing, while Wolf savagely chases down anyone who attempts to flee their appointed hour."
  }
];

// Active subtab state
let _activeLoreSubTab = 'hub';
let _loreChampFilter = { query: '', region: 'all', role: 'all' };
let _loreOracleFilter = 'all';

function initLoreTab() {
  renderLoreSubTabs();
  switchLoreSubTab(_activeLoreSubTab);
}

function switchLoreSubTab(tabKey) {
  _activeLoreSubTab = tabKey;
  
  document.querySelectorAll('.lore-subtab-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.tab === tabKey);
  });

  const views = [
    { key: 'hub', el: document.getElementById('loreViewHub') },
    { key: 'regions', el: document.getElementById('loreViewRegions') },
    { key: 'map', el: document.getElementById('loreViewMap') },
    { key: 'champions', el: document.getElementById('loreViewChampions') },
    { key: 'sagas', el: document.getElementById('loreViewSagas') },
    { key: 'comics', el: document.getElementById('loreViewComics') },
    { key: 'timeline', el: document.getElementById('loreViewTimeline') },
    { key: 'oracle', el: document.getElementById('loreViewOracle') }
  ];

  views.forEach(v => {
    if (v.el) {
      const isActive = (v.key === tabKey);
      v.el.style.display = isActive ? 'block' : 'none';
      v.el.classList.toggle('active', isActive);
    }
  });

  // Dynamic header updates
  const hdrSub = document.getElementById('loreHeaderSub');
  const hdrBadge = document.getElementById('loreHeaderBadge');
  const activeBreadcrumb = document.getElementById('loreActiveBreadcrumb');

  const metaMap = {
    hub: { name: "Overview Hub", sub: "The Grand Canonical Archive of Runeterra: Overview Hub, Regions, 173 Full Champion Biographies, Sagas, Graphic Novels & Map.", badge: "OVERVIEW HUB" },
    regions: { name: "14 Sovereign Regions", sub: "Explore the 14 Sovereign Factions, Capitals, and Cultural Ideals of Runeterra.", badge: "14 REGIONS • REGIONAL ATLAS" },
    map: { name: "Interactive Cartography", sub: "High-Definition 2048x2048 Cartography with Dynamic Zoom & Interactive Faction Crest Pins.", badge: "WORLD MAP • 2048x2048" },
    champions: { name: "Champion Biographies", sub: "Complete Canonical Biographies, Interpersonal Networks, and Faction Allegiances for all 173 Champions.", badge: "173 CHAMPIONS • CANON DOSSIERS" },
    sagas: { name: "Epic Historical Sagas", sub: "15 Major Canonical Chronicles: The Darkin War, Rune Wars, Ruination, and the Void Incursion.", badge: "15 HISTORICAL SAGAS" },
    comics: { name: "Official Graphic Novels", sub: "Canonical Graphic Novels and Comic Series from Riot Games and Marvel Entertainment.", badge: "OFFICIAL GRAPHIC NOVELS" },
    timeline: { name: "Cosmic Timeline", sub: "Chronological Flow of the 15 Major Epochs of Runeterra from Cosmic Genesis to Year 999 AN.", badge: "TIMELINE OF THE AGES" },
    oracle: { name: "Oracle & Interpersonal Bonds", sub: "Canonical Alliances, Blood Feuds, Rivalries, and Interpersonal Bonds of Runeterra.", badge: "28 CANONICAL RIVALRIES" }
  };

  if (metaMap[tabKey]) {
    if (hdrSub) hdrSub.textContent = metaMap[tabKey].sub;
    if (hdrBadge) hdrBadge.textContent = metaMap[tabKey].badge;
    if (activeBreadcrumb) activeBreadcrumb.textContent = metaMap[tabKey].name;
  }

  if (tabKey === 'hub') renderLoreHub();
  else if (tabKey === 'regions') renderLoreRegionsGrid();
  else if (tabKey === 'map') renderInteractiveMap();
  else if (tabKey === 'champions') renderLoreChampions();
  else if (tabKey === 'sagas') renderLoreSagas();
  else if (tabKey === 'comics') renderLoreComics();
  else if (tabKey === 'timeline') renderLoreTimeline();
  else if (tabKey === 'oracle') renderLoreOracle();
}

function renderLoreSubTabs() {
  const container = document.getElementById('loreSubTabsBar');
  if (!container) return;

  const tabs = [
    {
      id: 'hub',
      label: 'Overview Hub',
      badge: 'Main',
      icon: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path><polyline points="9 22 9 12 15 12 15 22"></polyline></svg>`
    },
    {
      id: 'regions',
      label: '14 Regions',
      badge: '14',
      icon: `<img src="assets/icons/crests/runeterra.png" class="subtab-asset-ico" alt="Regions">`
    },
    {
      id: 'map',
      label: 'Interactive Map',
      badge: 'HD',
      icon: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"></polygon></svg>`
    },
    {
      id: 'champions',
      label: '173 Champions',
      badge: '173',
      icon: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>`
    },
    {
      id: 'comics',
      label: 'Comics & Novels',
      badge: '14',
      icon: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect><line x1="3" y1="9" x2="21" y2="9"></line><line x1="9" y1="21" x2="9" y2="9"></line></svg>`
    },
    {
      id: 'sagas',
      label: 'Epic Sagas',
      badge: '15',
      icon: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"></path><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"></path></svg>`
    },
    {
      id: 'timeline',
      label: 'Cosmic Timeline',
      badge: '15',
      icon: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 14 14"></polyline></svg>`
    },
    {
      id: 'oracle',
      label: 'Oracle & Bonds',
      badge: '',
      icon: `<img src="assets/icons/runes/8200_sorcery.png" class="subtab-asset-ico" alt="Oracle">`
    }
  ];

  container.innerHTML = tabs.map(t => {
    const isActive = (_activeLoreSubTab === t.id);
    return `
      <button class="lore-subtab-btn ${isActive ? 'active' : ''}" data-tab="${t.id}" title="${escapeHtml(t.label)}" onclick="switchLoreSubTab('${t.id}')">
        <span class="subtab-icon-wrap">${t.icon}</span>
        <span class="subtab-text">${t.label}</span>
        ${t.badge ? `<span class="subtab-badge">${t.badge}</span>` : ''}
      </button>
    `;
  }).join('');
}

function renderLoreHub() {
  const container = document.getElementById('loreViewHub');
  if (!container) return;

  const comicsDb = (typeof OFFICIAL_COMICS_DATABASE !== 'undefined' && OFFICIAL_COMICS_DATABASE.length > 0)
    ? OFFICIAL_COMICS_DATABASE
    : LORE_COMICS;
  
  const totalIssues = comicsDb.reduce((acc, c) => acc + (c.issuesCount || (c.issues ? c.issues.length : 1)), 0);

  container.innerHTML = `
    <div class="lore-hub-wrap">
      <!-- Grand Hero Banner -->
      <div class="lore-hub-hero">
        <div class="lore-hub-hero-ambient"></div>
        <div class="lore-hub-hero-content">
          <div class="lore-hub-brand-pill">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"></path><path d="M2 12h20"></path></svg>
            <span>RUNETERRA UNIVERSE COMPENDIUM &bull; ${window.APP_VERSION || ""}</span>
          </div>
          <h1 class="lore-hub-hero-title">THE ARCHIVE OF RUNETERRA</h1>
          <p class="lore-hub-hero-desc">Immerse yourself in the living mythos of Runeterra: explore 14 sovereign regions, read 173 full canonical champion biographies, discover Marvel &amp; Riot graphic novels, and navigate 15 historical sagas.</p>

          <!-- Universe Lore Stats Bar -->
          <div class="lore-hub-stats-bar">
            <div class="lore-hub-stat-item" onclick="switchLoreSubTab('regions')" title="View 14 Sovereign Regions">
              <div class="lore-hub-stat-val">14</div>
              <div class="lore-hub-stat-label">Sovereign Regions</div>
            </div>
            <div class="lore-hub-stat-sep"></div>
            <div class="lore-hub-stat-item" onclick="switchLoreSubTab('champions')" title="View 173 Full Champion Biographies">
              <div class="lore-hub-stat-val">173</div>
              <div class="lore-hub-stat-label">Full Biographies</div>
            </div>
            <div class="lore-hub-stat-sep"></div>
            <div class="lore-hub-stat-item" onclick="switchLoreSubTab('comics')" title="View 14 Graphic Novels (${totalIssues} Issues)">
              <div class="lore-hub-stat-val">14</div>
              <div class="lore-hub-stat-label">Comics (${totalIssues} Issues)</div>
            </div>
            <div class="lore-hub-stat-sep"></div>
            <div class="lore-hub-stat-item" onclick="switchLoreSubTab('sagas')" title="View 15 Canonical Historical Sagas">
              <div class="lore-hub-stat-val">15</div>
              <div class="lore-hub-stat-label">Historical Sagas</div>
            </div>
            <div class="lore-hub-stat-sep"></div>
            <div class="lore-hub-stat-item" onclick="switchLoreSubTab('timeline')" title="View 15 Epochs in Cosmic Timeline">
              <div class="lore-hub-stat-val">15</div>
              <div class="lore-hub-stat-label">Cosmic Epochs</div>
            </div>
          </div>
        </div>
      </div>

      <!-- Featured Spotlight Cards Row -->
      <div class="lore-hub-spotlight-row">
        <!-- Spotlight 1: Featured Graphic Novel -->
        <div class="lore-spotlight-card comic-spotlight">
          <div class="lore-spotlight-bg" style="background-image: linear-gradient(135deg, rgba(1,10,19,0.85) 0%, rgba(1,10,19,0.95) 100%), url('assets/covers/freljord.jpg');"></div>
          <div class="lore-spotlight-badge">FEATURED GRAPHIC NOVEL &bull; MARVEL</div>
          <h3 class="lore-spotlight-title">Ashe: Warmother</h3>
          <p class="lore-spotlight-desc">Witness the brutal frozen origins of the Frost Archer and the struggle to unite the savage northern tribes under the banner of Avarosa.</p>
          <div class="lore-spotlight-actions">
            <button type="button" class="lore-btn-primary" onclick="openComicReader('ashewarmother', 'ashewarmother/issue-1')">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" style="vertical-align:-1px;margin-right:5px;"><polygon points="5 3 19 12 5 21 5 3"></polygon></svg>
              <span>READ ISSUE #1 NOW</span>
            </button>
            <button type="button" class="lore-btn-secondary" onclick="switchLoreSubTab('comics')">VIEW ALL COMICS &rarr;</button>
          </div>
        </div>

        <!-- Spotlight 2: Featured Epic Saga -->
        <div class="lore-spotlight-card saga-spotlight">
          <div class="lore-spotlight-bg" style="background-image: linear-gradient(135deg, rgba(1,10,19,0.85) 0%, rgba(1,10,19,0.95) 100%), url('assets/covers/runeterra.jpg');"></div>
          <div class="lore-spotlight-badge">EPIC HISTORICAL SAGA</div>
          <h3 class="lore-spotlight-title">The Rune Wars</h3>
          <p class="lore-spotlight-desc">The apocalyptic cataclysm that nearly obliterated Runeterra, when mortal civilizations wielded raw cosmic World Runes in devastating total warfare.</p>
          <div class="lore-spotlight-actions">
            <button type="button" class="lore-btn-primary" onclick="openSagaModal('rune-wars')">EXPLORE SAGA &rarr;</button>
            <button type="button" class="lore-btn-secondary" onclick="switchLoreSubTab('sagas')">ALL 15 SAGAS &rarr;</button>
          </div>
        </div>
      </div>

      <!-- Primary Category Portals Grid -->
      <div class="lore-hub-section-header">
        <div class="lore-section-label">EXPLORE RUNETERRA</div>
        <h2 class="lore-section-heading">Archive Portals &amp; Compendiums</h2>
      </div>

      <div class="lore-hub-portals-grid">
        <!-- Card 1: 14 Regions -->
        <div class="lore-portal-card" onclick="switchLoreSubTab('regions')">
          <div class="lore-portal-cover" style="background-image: url('assets/covers/demacia.jpg');">
            <span class="lore-portal-tag">14 SOVEREIGN NATIONS</span>
            <img src="assets/icons/crests/demacia.png" class="lore-portal-crest" alt="Regions">
          </div>
          <div class="lore-portal-body">
            <h3 class="lore-portal-title">14 Regions of Runeterra</h3>
            <p class="lore-portal-desc">Demacia, Noxus, Ionia, Freljord, Piltover, Zaun, Shurima, Targon, Bilgewater, Shadow Isles, Ixtal, Bandle City, The Void, and Runeterra.</p>
            <span class="lore-portal-link">ENTER REGIONS ATLAS &rarr;</span>
          </div>
        </div>

        <!-- Card 2: 173 Champion Biographies -->
        <div class="lore-portal-card" onclick="switchLoreSubTab('champions')">
          <div class="lore-portal-cover" style="background-image: url('assets/covers/ionia.jpg');">
            <span class="lore-portal-tag">173 FULL BIOGRAPHIES</span>
            <img src="assets/icons/crests/ionia.png" class="lore-portal-crest" alt="Champions">
          </div>
          <div class="lore-portal-body">
            <h3 class="lore-portal-title">Champion Biographies &amp; Lore</h3>
            <p class="lore-portal-desc">100% complete canonical Riot Universe biographies, personal origins, faction affiliations, allies, and nemeses for every champion.</p>
            <span class="lore-portal-link">SEARCH BIOGRAPHIES &rarr;</span>
          </div>
        </div>

        <!-- Card 3: Comics & Graphic Novels -->
        <div class="lore-portal-card" onclick="switchLoreSubTab('comics')">
          <div class="lore-portal-cover" style="background-image: url('assets/covers/noxus.jpg');">
            <span class="lore-portal-tag">14 OFFICIAL SERIES &bull; ${totalIssues} ISSUES</span>
            <img src="assets/icons/crests/noxus.png" class="lore-portal-crest" alt="Comics">
          </div>
          <div class="lore-portal-body">
            <h3 class="lore-portal-title">Comics &amp; Graphic Novels</h3>
            <p class="lore-portal-desc">Full canonical comic series produced by Marvel &amp; Riot Games. Read Ashe, Lux, Zed, Darius, Sentinels of Light, Star Guardian, and K/DA in the in-client reader.</p>
            <span class="lore-portal-link">BROWSE COMIC GALLERY &rarr;</span>
          </div>
        </div>

        <!-- Card 4: Interactive Cartography -->
        <div class="lore-portal-card" onclick="switchLoreSubTab('map')">
          <div class="lore-portal-cover" style="background-image: url('assets/covers/piltover.jpg');">
            <span class="lore-portal-tag">2048x2048 CARTOGRAPHY</span>
            <img src="assets/icons/crests/piltover.png" class="lore-portal-crest" alt="World Map">
          </div>
          <div class="lore-portal-body">
            <h3 class="lore-portal-title">Interactive World Map</h3>
            <p class="lore-portal-desc">Zoomable and pannable high-resolution cartographic map with faction crest pins, regional borders, and atmospheric ambient soundscapes.</p>
            <span class="lore-portal-link">LAUNCH WORLD MAP &rarr;</span>
          </div>
        </div>

        <!-- Card 5: 15 Epic Sagas -->
        <div class="lore-portal-card" onclick="switchLoreSubTab('sagas')">
          <div class="lore-portal-cover" style="background-image: url('assets/covers/shadow-isles.jpg');">
            <span class="lore-portal-tag">15 HISTORICAL SAGAS</span>
            <img src="assets/icons/crests/shadow-isles.png" class="lore-portal-crest" alt="Sagas">
          </div>
          <div class="lore-portal-body">
            <h3 class="lore-portal-title">Epic Historical Sagas</h3>
            <p class="lore-portal-desc">Comprehensive chronicles of Runeterra's defining wars, the Ruination, the Darkin War, the Siege of the Immortal Bastion, and the Mage Rebellion.</p>
            <span class="lore-portal-link">READ EPIC SAGAS &rarr;</span>
          </div>
        </div>

        <!-- Card 6: Cosmic Timeline -->
        <div class="lore-portal-card" onclick="switchLoreSubTab('timeline')">
          <div class="lore-portal-cover" style="background-image: url('assets/covers/mount-targon.jpg');">
            <span class="lore-portal-tag">15 COSMIC EPOCHS</span>
            <img src="assets/icons/crests/mount-targon.png" class="lore-portal-crest" alt="Timeline">
          </div>
          <div class="lore-portal-body">
            <h3 class="lore-portal-title">Timeline of the Ages</h3>
            <p class="lore-portal-desc">Chronological flow of reality from the Primordial Void, the Shuriman Golden Age, the Rune Wars, up to the modern era of Year 999 AN.</p>
            <span class="lore-portal-link">VIEW COSMIC TIMELINE &rarr;</span>
          </div>
        </div>
      </div>
    </div>
  `;
}

function renderLoreRegionsGrid() {
  const container = document.getElementById('loreRegionsGrid');
  if (!container) return;

  container.innerHTML = LORE_REGIONS.map(r => {
    return `
      <div class="lore-region-card" onclick="openRegionDetailModal('${r.id}')" style="--region-theme:${r.themeColor};">
        <div class="lore-region-cover-wrap">
          <img class="lore-region-cover" src="${r.cover}" alt="${r.name}" onerror="this.src='assets/covers/runeterra.jpg'">
          <div class="lore-region-cover-overlay"></div>
          <img class="lore-region-crest-mini" src="${r.crest}" alt="${r.name} Crest">
        </div>
        <div class="lore-region-content">
          <div class="lore-region-name-row">
            <span class="lore-region-name">${r.name}</span>
            <span class="lore-region-badge">${r.champions.length} Champions</span>
          </div>
          <div class="lore-region-subtitle">${r.subtitle}</div>
          <p class="lore-region-desc">${r.overview}</p>
          <div class="lore-region-footer">
            <span class="lore-region-ideals"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="var(--gold-2)" stroke-width="2" style="vertical-align:-1px;margin-right:3px;"><path d="M12 3v18"></path><path d="M6 8l6-5 6 5"></path><path d="M6 12a4 4 0 0 1-4-4 4 4 0 0 1 8 0 4 4 0 0 1-4 4z"></path><path d="M18 12a4 4 0 0 1-4-4 4 4 0 0 1 8 0 4 4 0 0 1-4 4z"></path></svg>${r.ideals.split(',')[0]}</span>
            <button type="button" class="lore-region-explore-btn" onclick="event.stopPropagation(); openRegionDetailModal('${r.id}')">EXPLORE &rarr;</button>
          </div>
        </div>
      </div>
    `;
  }).join('');
}

function openRegionDetailModal(regionId) {
  const r = LORE_REGIONS.find(x => x.id === regionId);
  if (!r) return;

  const modal = document.getElementById('loreModal');
  const title = document.getElementById('loreModalTitle');
  const body = document.getElementById('loreModalBody');
  if (!modal || !body) return;

  if (title) title.innerText = `${r.name.toUpperCase()} — REGIONAL INTEL & ARCHIVES`;

  const patch = getLoreDDragonPatch();

  const champsHtml = r.champions.map(cId => {
    const iconUrl = `https://ddragon.leagueoflegends.com/cdn/${patch}/img/champion/${cId}.png`;
    const champEntry = (typeof CHAMPION_LORE_DATABASE !== 'undefined' && CHAMPION_LORE_DATABASE[cId]) ? CHAMPION_LORE_DATABASE[cId] : null;
    const champName = champEntry ? champEntry.name : cId;
    const champTitle = champEntry ? champEntry.title : '';

    return `
      <div class="lore-champ-chip" onclick="openChampionBiographyModal('${cId}')" title="${champName} ${champTitle ? '— ' + champTitle : ''} (Click to read biography)">
        <img src="${iconUrl}" alt="${cId}" onerror="this.src='assets/app.png'">
        <div class="lore-champ-chip-info">
          <span class="lore-champ-chip-name">${champName}</span>
          ${champTitle ? `<span class="lore-champ-chip-sub">${champTitle}</span>` : ''}
        </div>
      </div>
    `;
  }).join('');

  body.innerHTML = `
    <div class="lore-region-hero" style="background-image: linear-gradient(180deg, rgba(1,10,19,0.2) 0%, rgba(1,10,19,0.95) 100%), url('${r.cover}');">
      <img class="lore-region-hero-crest" src="${r.crest}" alt="${r.name} Crest">
      <div class="lore-region-hero-meta">
        <h2 class="lore-region-hero-title">${r.name}</h2>
        <div class="lore-region-hero-sub">${r.subtitle}</div>
      </div>
    </div>

    <div class="lore-region-specs-grid">
      <div class="lore-spec-item">
        <span class="lore-spec-label">CAPITAL</span>
        <span class="lore-spec-val">${r.capital}</span>
      </div>
      <div class="lore-spec-item">
        <span class="lore-spec-label">GOVERNANCE</span>
        <span class="lore-spec-val">${r.ruler}</span>
      </div>
      <div class="lore-spec-item">
        <span class="lore-spec-label">CULTURAL VALUES</span>
        <span class="lore-spec-val">${r.ideals}</span>
      </div>
    </div>

    <div class="lore-article-body">
      ${r.loreDetails}
    </div>

    <div class="lore-champs-section">
      <div class="lore-section-label">AFFILIATED CHAMPIONS (${r.champions.length}) &bull; CLICK TO READ LORE</div>
      <div class="lore-champs-grid">
        ${champsHtml}
      </div>
    </div>
  `;

  modal.classList.add('active');
  modal.classList.add('open');
  modal.style.display = 'flex';
}

function renderLoreSagas() {
  const container = document.getElementById('loreSagasList');
  if (!container) return;

  container.innerHTML = LORE_SAGAS.map(s => {
    return `
      <div class="lore-saga-card" onclick="openSagaModal('${s.id}')">
        <div class="lore-saga-cover" style="background-image:url('${s.cover}');">
          <span class="lore-saga-tag">${s.tag}</span>
        </div>
        <div class="lore-saga-body">
          <div class="lore-saga-meta">
            <span><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="vertical-align:-1px;margin-right:2px;"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 14 14"></polyline></svg>${s.era}</span>
            <span><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="vertical-align:-1px;margin-right:2px;"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"></path><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"></path></svg>${s.readTime}</span>
          </div>
          <h3 class="lore-saga-title">${s.title}</h3>
          <div class="lore-saga-subtitle">${s.subtitle}</div>
          <p class="lore-saga-excerpt">${s.excerpt}</p>
          <button type="button" class="lore-saga-btn" onclick="event.stopPropagation(); openSagaModal('${s.id}')">READ CHRONICLE &rarr;</button>
        </div>
      </div>
    `;
  }).join('');
}

function openSagaModal(sagaId) {
  const cleanId = String(sagaId || '').replace(/^saga-/, '');
  const s = LORE_SAGAS.find(x => x.id === sagaId || x.id === cleanId || x.id.replace(/-/g, '') === cleanId.replace(/-/g, ''));
  if (!s) return;

  const modal = document.getElementById('loreModal');
  const title = document.getElementById('loreModalTitle');
  const body = document.getElementById('loreModalBody');
  if (!modal || !body) return;

  if (title) title.innerText = s.title.toUpperCase();

  body.innerHTML = `
    <div class="lore-saga-reader-hdr" style="background-image: linear-gradient(180deg, rgba(1,10,19,0.3) 0%, rgba(1,10,19,0.98) 100%), url('${s.cover}');">
      <span class="lore-saga-tag" style="margin-bottom:12px;">${s.tag}</span>
      <h1 class="lore-reader-title">${s.title}</h1>
      <div class="lore-reader-sub">${s.subtitle}</div>
      <div class="lore-reader-meta"><span>Epoch: ${s.era}</span> &bull; <span>Length: ${s.readTime}</span></div>
    </div>
    <div class="lore-reader-text">
      ${s.content}
    </div>
  `;

  modal.classList.add('active');
  modal.classList.add('open');
  modal.style.display = 'flex';
}

function renderLoreTimeline() {
  const container = document.getElementById('loreTimelineContainer');
  if (!container) return;

  container.innerHTML = `
    <div class="lore-timeline-intro">
      <div class="lore-timeline-badge"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="vertical-align:-1px;margin-right:4px;"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 14 14"></polyline></svg>CHRONICLES OF RUNETERRA</div>
      <h2>The Complete Historical Epochs of Runeterra</h2>
      <p>A comprehensive chronological flow from the primordial cosmic birth before recorded time to the modern revolutions shaping the world today.</p>
    </div>
    <div class="lore-timeline-flow">
      ${LORE_TIMELINE_DATA.map((e, idx) => `
        <div class="lore-timeline-node ${idx % 2 === 0 ? 'left' : 'right'}">
          <div class="lore-timeline-dot"></div>
          <div class="lore-timeline-card">
            <span class="lore-node-era">${e.era} &bull; ${e.time}</span>
            <h4 class="lore-node-title">${e.title}</h4>
            <p class="lore-node-desc">${e.desc}</p>
          </div>
        </div>
      `).join('')}
    </div>
  `;
}

function renderLoreOracle() {
  const container = document.getElementById('loreOracleContainer');
  if (!container) return;

  let list = LORE_RIVALRIES_DATA;
  if (_loreOracleFilter === 'nemesis') {
    list = list.filter(x => x.type === 'nemesis');
  } else if (_loreOracleFilter === 'alliance') {
    list = list.filter(x => x.type === 'alliance');
  }

  container.innerHTML = `
    <div class="lore-oracle-intro">
      <div class="lore-oracle-badge"><img src="assets/icons/runes/8200_sorcery.png" class="subtab-asset-ico" style="width:14px;height:14px;vertical-align:-2px;margin-right:5px;">CANONICAL INTERPERSONAL ARCHIVES</div>
      <h2>Champion Nemeses, Blood Feuds &amp; Canonical Alliances</h2>
      <p>Explore the intricate relationships, bitter blood feuds, and unbreakable sisterhoods/bonds between the heroes of Runeterra.</p>
      
      <div class="lore-oracle-filter-bar">
        <button type="button" class="lore-oracle-pill ${(_loreOracleFilter === 'all') ? 'active' : ''}" onclick="setLoreOracleFilter('all')">ALL RELATIONS (${LORE_RIVALRIES_DATA.length})</button>
        <button type="button" class="lore-oracle-pill ${(_loreOracleFilter === 'nemesis') ? 'active' : ''}" onclick="setLoreOracleFilter('nemesis')">BLOOD FEUDS &amp; NEMESES (${LORE_RIVALRIES_DATA.filter(x => x.type === 'nemesis').length})</button>
        <button type="button" class="lore-oracle-pill ${(_loreOracleFilter === 'alliance') ? 'active' : ''}" onclick="setLoreOracleFilter('alliance')">CANONICAL ALLIANCES &amp; BONDS (${LORE_RIVALRIES_DATA.filter(x => x.type === 'alliance').length})</button>
      </div>
    </div>

    <div class="lore-rivalries-grid">
      ${list.map(r => {
        const patch = getLoreDDragonPatch();
        const p1Img = `https://ddragon.leagueoflegends.com/cdn/${patch}/img/champion/${r.p1}.png`;
        const p2Img = `https://ddragon.leagueoflegends.com/cdn/${patch}/img/champion/${r.p2}.png`;
        const isNemesis = r.type === 'nemesis';

        return `
          <div class="lore-rivalry-card ${isNemesis ? 'is-nemesis' : 'is-alliance'}">
            <div class="lore-rivalry-pair">
              <div class="lore-rival-champ" onclick="openChampionBiographyModal('${r.p1}')" title="Read ${r.p1}'s lore">
                <img src="${p1Img}" alt="${r.p1}" onerror="this.src='assets/app.png'">
                <span class="lore-rival-name">${r.p1}</span>
              </div>
              <div class="lore-rival-vs ${isNemesis ? 'vs' : 'bond'}">${isNemesis ? 'VS' : '&amp;'}</div>
              <div class="lore-rival-champ" onclick="openChampionBiographyModal('${r.p2}')" title="Read ${r.p2}'s lore">
                <img src="${p2Img}" alt="${r.p2}" onerror="this.src='assets/app.png'">
                <span class="lore-rival-name">${r.p2}</span>
              </div>
            </div>
            <div class="lore-rival-tag ${isNemesis ? 'tag-nemesis' : 'tag-alliance'}">${r.tag}</div>
            <p class="lore-rival-desc">${r.desc}</p>
          </div>
        `;
      }).join('')}
    </div>
  `;
}

function setLoreOracleFilter(filterKey) {
  _loreOracleFilter = filterKey;
  renderLoreOracle();
}

// ============================================================================
// CHAMPION BIOGRAPHIES ARCHIVE BROWSER (ALL 173 CHAMPIONS)
// ============================================================================

function renderLoreChampions(onlyGrid = false) {
  const container = document.getElementById('loreViewChampions');
  if (!container) return;

  const db = (typeof CHAMPION_LORE_DATABASE !== 'undefined') ? CHAMPION_LORE_DATABASE : {};
  let champKeys = Object.keys(db);

  // Fallback to LOL_DATA if database not loaded
  if (champKeys.length === 0 && window.lolData && window.lolData.champions) {
    window.lolData.champions.forEach(c => {
      db[c.id] = {
        id: c.id,
        name: c.name,
        title: c.title,
        faction: (typeof getChampionFaction === 'function') ? getChampionFaction(c.id, c.name) : 'runeterra',
        roles: c.roles || ['Fighter'],
        lanes: c.lanes || ['Top'],
        blurb: '',
        lore: 'Full lore available in offline archive.',
        allies: [],
        rivals: []
      };
    });
    champKeys = Object.keys(db);
  }

  // Filter champions
  const q = (_loreChampFilter.query || '').toLowerCase().trim();
  const reg = _loreChampFilter.region || 'all';
  const role = _loreChampFilter.role || 'all';

  let filtered = champKeys.map(k => db[k]).filter(c => {
    if (!c) return false;
    if (q) {
      const matchName = (c.name || '').toLowerCase().includes(q);
      const matchTitle = (c.title || '').toLowerCase().includes(q);
      const matchId = (c.id || '').toLowerCase().includes(q);
      if (!matchName && !matchTitle && !matchId) return false;
    }
    if (reg !== 'all' && (c.faction || '').toLowerCase() !== reg.toLowerCase()) {
      return false;
    }
    if (role !== 'all') {
      const roles = (c.roles || []).map(r => (r || '').toLowerCase());
      if (!roles.includes(role.toLowerCase())) return false;
    }
    return true;
  });

  const patch = getLoreDDragonPatch();

  const cardsHtml = filtered.map(c => {
    const iconUrl = `https://ddragon.leagueoflegends.com/cdn/${patch}/img/champion/${c.id}.png`;
    const faction = c.faction || 'runeterra';
    const crestUrl = `assets/icons/crests/${faction}.png`;
    const excerpt = c.blurb ? c.blurb.substring(0, 140) + '...' : (c.lore ? c.lore.substring(0, 140) + '...' : 'Champion of Runeterra.');
    const roleTag = (c.roles && c.roles[0]) ? c.roles[0] : 'Hero';

    return `
      <div class="lore-archive-card" onclick="openChampionBiographyModal('${c.id}')" title="Click to read ${c.name}'s complete canonical biography">
        <div class="lore-archive-card-hdr">
          <img class="lore-archive-avatar" src="${iconUrl}" alt="${c.name}" onerror="this.src='assets/app.png'">
          <div class="lore-archive-hdr-meta">
            <div class="lore-archive-name-row">
              <span class="lore-archive-name">${c.name}</span>
              <img class="lore-archive-crest" src="${crestUrl}" alt="${faction}" title="Region: ${faction.toUpperCase()}">
            </div>
            <span class="lore-archive-title">${c.title || 'League Champion'}</span>
            <div class="lore-archive-tags-row">
              <span class="lore-archive-faction-tag">${faction.toUpperCase()}</span>
              <span class="lore-archive-role-tag">${roleTag}</span>
            </div>
          </div>
        </div>
        <p class="lore-archive-excerpt">${excerpt}</p>
        <div class="lore-archive-footer">
          <span class="lore-archive-read-btn">READ BIOGRAPHY &rarr;</span>
        </div>
      </div>
    `;
  }).join('');

  const gridEl = document.getElementById('loreChampArchiveGrid');
  const countEl = document.getElementById('loreChampCountBadge');
  const clearBtn = document.getElementById('loreChampSearchClearBtn');

  if (onlyGrid && gridEl && countEl) {
    gridEl.innerHTML = cardsHtml;
    countEl.innerHTML = `<b>${filtered.length}</b> / 173 Champions`;
    if (clearBtn) clearBtn.style.display = _loreChampFilter.query ? 'inline-block' : 'none';
    return;
  }

  container.innerHTML = `
    <div class="lore-archive-hdr-layout">
      <div class="lore-archive-search-bar">
        <div class="lore-archive-input-wrap">
          <svg class="lore-search-svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
          <input type="text" id="loreChampSearchInput" class="lore-archive-input" placeholder="Search champion by name, title, or keyword..." value="${escapeHtml(_loreChampFilter.query)}" oninput="onLoreChampSearch(this.value)">
          <button id="loreChampSearchClearBtn" class="lore-search-clear" onclick="clearLoreChampSearch()" style="display:${_loreChampFilter.query ? 'inline-block' : 'none'};">&times;</button>
        </div>

        <div class="lore-archive-filters-row">
          <div class="lore-filter-select-wrap">
            <span class="lore-filter-label">REGION:</span>
            <select class="lore-filter-select" onchange="onLoreChampRegionChange(this.value)">
              <option value="all" ${reg === 'all' ? 'selected' : ''}>All 14 Regions</option>
              <option value="demacia" ${reg === 'demacia' ? 'selected' : ''}>Demacia</option>
              <option value="noxus" ${reg === 'noxus' ? 'selected' : ''}>Noxus</option>
              <option value="ionia" ${reg === 'ionia' ? 'selected' : ''}>Ionia</option>
              <option value="freljord" ${reg === 'freljord' ? 'selected' : ''}>Freljord</option>
              <option value="piltover" ${reg === 'piltover' ? 'selected' : ''}>Piltover</option>
              <option value="zaun" ${reg === 'zaun' ? 'selected' : ''}>Zaun</option>
              <option value="shurima" ${reg === 'shurima' ? 'selected' : ''}>Shurima</option>
              <option value="mount-targon" ${reg === 'mount-targon' ? 'selected' : ''}>Mount Targon</option>
              <option value="bilgewater" ${reg === 'bilgewater' ? 'selected' : ''}>Bilgewater</option>
              <option value="shadow-isles" ${reg === 'shadow-isles' ? 'selected' : ''}>Shadow Isles</option>
              <option value="void" ${reg === 'void' ? 'selected' : ''}>The Void</option>
              <option value="ixtal" ${reg === 'ixtal' ? 'selected' : ''}>Ixtal</option>
              <option value="bandle-city" ${reg === 'bandle-city' ? 'selected' : ''}>Bandle City</option>
              <option value="runeterra" ${reg === 'runeterra' ? 'selected' : ''}>Runeterra (Unbound)</option>
            </select>
          </div>

          <div class="lore-filter-select-wrap">
            <span class="lore-filter-label">ROLE:</span>
            <select class="lore-filter-select" onchange="onLoreChampRoleChange(this.value)">
              <option value="all" ${role === 'all' ? 'selected' : ''}>All Roles</option>
              <option value="fighter" ${role === 'fighter' ? 'selected' : ''}>Fighter</option>
              <option value="mage" ${role === 'mage' ? 'selected' : ''}>Mage</option>
              <option value="assassin" ${role === 'assassin' ? 'selected' : ''}>Assassin</option>
              <option value="marksman" ${role === 'marksman' ? 'selected' : ''}>Marksman</option>
              <option value="tank" ${role === 'tank' ? 'selected' : ''}>Tank</option>
              <option value="support" ${role === 'support' ? 'selected' : ''}>Support</option>
            </select>
          </div>

          <div class="lore-archive-count-badge" id="loreChampCountBadge">
            <b>${filtered.length}</b> / 173 Champions
          </div>
        </div>
      </div>
    </div>

    <div class="lore-archive-grid" id="loreChampArchiveGrid">
      ${cardsHtml}
    </div>
  `;
}

function onLoreChampSearch(val) {
  _loreChampFilter.query = val;
  renderLoreChampions(true);
}

function clearLoreChampSearch() {
  _loreChampFilter.query = '';
  const input = document.getElementById('loreChampSearchInput');
  if (input) input.value = '';
  renderLoreChampions(true);
}

function onLoreChampRegionChange(val) {
  _loreChampFilter.region = val;
  renderLoreChampions(true);
}

function onLoreChampRoleChange(val) {
  _loreChampFilter.role = val;
  renderLoreChampions(true);
}

function openChampionBiographyModal(champId) {
  const db = (typeof CHAMPION_LORE_DATABASE !== 'undefined') ? CHAMPION_LORE_DATABASE : {};
  let c = db[champId];

  if (!c && window.lolData && window.lolData.champions) {
    const raw = window.lolData.champions.find(x => x.id === champId);
    if (raw) {
      c = {
        id: raw.id,
        name: raw.name,
        title: raw.title,
        faction: (typeof getChampionFaction === 'function') ? getChampionFaction(raw.id, raw.name) : 'runeterra',
        roles: raw.roles || ['Fighter'],
        lore: 'Lore bio stored in local archive.',
        allies: [],
        rivals: []
      };
    }
  }

  if (!c) return;

  const modal = document.getElementById('loreModal');
  const title = document.getElementById('loreModalTitle');
  const body = document.getElementById('loreModalBody');
  if (!modal || !body) return;

  if (title) title.innerText = `${c.name.toUpperCase()} — CANONICAL BIOGRAPHY`;

  const splashUrl = `https://ddragon.leagueoflegends.com/cdn/img/champion/splash/${c.id}_0.jpg`;
  const iconUrl = `https://ddragon.leagueoflegends.com/cdn/${getLoreDDragonPatch()}/img/champion/${c.id}.png`;
  const faction = c.faction || 'runeterra';
  const regionCrest = `assets/icons/crests/${faction}.png`;
  const regionCover = `assets/covers/${faction}.jpg`;

  // Format lore into readable HTML paragraphs with word count & reading time
  const rawLore = (c.lore || c.blurb || 'No lore biography recorded.').trim();
  const wordCount = rawLore.split(/\s+/).filter(Boolean).length;
  const readMins = Math.max(1, Math.round(wordCount / 180));
  const isFull = rawLore.length > 800;

  let paragraphs = rawLore
    .split(/\n+/)
    .map(p => p.trim())
    .filter(p => p.length > 0);

  // If bio was compacted without newlines (e.g. 'fall.In ancient'), split at sentence boundary
  if (paragraphs.length <= 2 && rawLore.length > 500) {
    const expanded = rawLore.replace(/([.!?])([A-Z])/g, '$1\n\n$2');
    paragraphs = expanded
      .split(/\n+/)
      .map(p => p.trim())
      .filter(p => p.length > 0);
  }

  const loreText = paragraphs.map((p, idx) => {
    const isFirst = (idx === 0);
    return `<p class="lore-bio-p ${isFirst ? 'drop-cap-p' : ''}">${p}</p>`;
  }).join('');

  // Allies and Rivals chips
  const alliesHtml = (c.allies && c.allies.length > 0)
    ? c.allies.map(aId => {
        const allyObj = db[aId] || { name: aId };
        const aImg = `https://ddragon.leagueoflegends.com/cdn/${getLoreDDragonPatch()}/img/champion/${aId}.png`;
        return `
          <div class="lore-rel-chip ally" onclick="openChampionBiographyModal('${aId}')" title="Read ally ${allyObj.name}'s biography">
            <img src="${aImg}" alt="${aId}" onerror="this.src='assets/app.png'">
            <span>${allyObj.name}</span>
          </div>
        `;
      }).join('')
    : '<span class="lore-rel-none">None recorded in imperial archives</span>';

  const rivalsHtml = (c.rivals && c.rivals.length > 0)
    ? c.rivals.map(rId => {
        const rivalObj = db[rId] || { name: rId };
        const rImg = `https://ddragon.leagueoflegends.com/cdn/${getLoreDDragonPatch()}/img/champion/${rId}.png`;
        return `
          <div class="lore-rel-chip rival" onclick="openChampionBiographyModal('${rId}')" title="Read rival ${rivalObj.name}'s biography">
            <img src="${rImg}" alt="${rId}" onerror="this.src='assets/app.png'">
            <span>${rivalObj.name}</span>
          </div>
        `;
      }).join('')
    : '<span class="lore-rel-none">No active blood feuds</span>';

  body.innerHTML = `
    <div class="lore-bio-hero" style="background-image: linear-gradient(to bottom, rgba(1,10,19,0.3) 0%, rgba(1,10,19,0.92) 80%, #010a13 100%), url('${splashUrl}'), url('${regionCover}');">
      <div class="lore-bio-crest-watermark">
        <img src="${regionCrest}" alt="${faction}" onerror="this.style.display='none';">
      </div>
      <div class="lore-bio-hero-content">
        <img class="lore-bio-avatar" src="${iconUrl}" alt="${c.name}" onerror="this.src='assets/app.png'">
        <div class="lore-bio-hero-text">
          <h1 class="lore-bio-name">${c.name}</h1>
          <div class="lore-bio-title">${c.title || 'League Champion'}</div>
          <div class="lore-bio-tags-row">
            <span class="lore-bio-region-tag" onclick="closeLoreModal(); switchLoreSubTab('regions'); openRegionDetailModal('${faction}');" title="Explore ${faction.toUpperCase()} regional intel">
              <img src="${regionCrest}" alt="${faction}">
              <span>${faction.toUpperCase()}</span>
            </span>
            ${(c.roles || []).map(r => `<span class="lore-bio-role-tag">${r}</span>`).join('')}
            ${(c.lanes || []).map(l => `<span class="lore-bio-lane-tag">${l}</span>`).join('')}
          </div>
        </div>
      </div>
    </div>

    <div class="lore-bio-body-layout">
      <div class="lore-bio-main-col">
        <div class="lore-bio-section-title-row">
          <div class="lore-bio-section-title">CANONICAL BIOGRAPHY</div>
          <span class="lore-bio-readtime-badge">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="vertical-align:-1px;margin-right:4px;"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 14 14"></polyline></svg>
            ${isFull ? '100% COMPLETE CANON' : 'OFFICIAL DOSSIER'} &bull; ${readMins} MIN READ &bull; ${wordCount.toLocaleString()} WORDS
          </span>
        </div>
        <div class="lore-bio-text-wrap">
          ${loreText}
        </div>
      </div>

      <div class="lore-bio-side-col">
        <div class="lore-side-box">
          <div class="lore-side-title">CANONICAL ALLIES</div>
          <div class="lore-rel-chips-grid">
            ${alliesHtml}
          </div>
        </div>

        <div class="lore-side-box">
          <div class="lore-side-title">NEMESES &amp; RIVALS</div>
          <div class="lore-rel-chips-grid">
            ${rivalsHtml}
          </div>
        </div>

        <div class="lore-side-box lore-wiki-jump-box">
          <div class="lore-side-title">TACTICAL DATABASE</div>
          <p style="font-size:0.8rem;color:var(--gold-2);margin-bottom:10px;">Inspect ${c.name}'s combat abilities, damage scaling formulas, base stats, and complete skin gallery in Hextech Wiki.</p>
          <button type="button" class="lore-jump-wiki-btn" onclick="inspectChampionWiki('${c.id}')">
            <span>OPEN IN HEXTECH WIKI &rarr;</span>
          </button>
        </div>
      </div>
    </div>
  `;

  modal.classList.add('active');
  modal.classList.add('open');
  modal.style.display = 'flex';
}

function closeLoreModal() {
  const modal = document.getElementById('loreModal');
  if (modal) {
    modal.classList.remove('active');
    modal.classList.remove('open');
    modal.style.display = 'none';
  }
}

function inspectChampionWiki(champId) {
  closeLoreModal();
  if (typeof switchAppTab === 'function') {
    switchAppTab('wiki');
    setTimeout(() => {
      if (typeof openChampionWikiModal === 'function') {
        openChampionWikiModal(champId);
      }
    }, 150);
  }
}


// ============================================================================
// RUNETERRA INTERACTIVE WORLD MAP ENGINE (2048x2048 High-Definition Cartography)
// ============================================================================

const LORE_MAP_PINS = [
  { id: "freljord", name: "Freljord", top: 29, left: 33, theme: "#00b4d8", desc: "Harsh frozen tundra of Iceborn tribes and primal demigods." },
  { id: "demacia", name: "Demacia", top: 47, left: 23, theme: "#5bc0be", desc: "Kingdom of petricite towers, justice, and the Dauntless Vanguard." },
  { id: "noxus", name: "Noxus", top: 44, left: 49, theme: "#e63946", desc: "Brutal expansionist empire ruled from the Immortal Bastion." },
  { id: "ionia", name: "Ionia", top: 38, left: 74, theme: "#e0aaff", desc: "The First Lands, archipelago of spirit balance and living magic." },
  { id: "piltover", name: "Piltover", top: 52, left: 57, theme: "#ffd166", desc: "The City of Progress, maritime canals and Hextech science." },
  { id: "zaun", name: "Zaun", top: 55, left: 57, theme: "#06d6a0", desc: "The industrial undercity of Chemtech and ingenious survival." },
  { id: "shurima", name: "Shurima", top: 67, left: 48, theme: "#f4a261", desc: "Resurrected desert empire of the Sun Disc and Ascended god-warriors." },
  { id: "mount-targon", name: "Mount Targon", top: 70, left: 38, theme: "#7209b7", desc: "Towering cosmic mountain touched by stars and divine celestial Aspects." },
  { id: "ixtal", name: "Ixtal", top: 65, left: 64, theme: "#52b788", desc: "Ancient jungle arcology of mathematical elemental mastery." },
  { id: "bilgewater", name: "Bilgewater", top: 58, left: 75, theme: "#2a9d8f", desc: "Lawless pirate archipelago, monster hunters and Buhru temples." },
  { id: "shadow-isles", name: "Shadow Isles", top: 69, left: 88, theme: "#2ec4b6", desc: "Cursed domain of the Black Mist and undying spectral torment." },
  { id: "void", name: "The Void", top: 76, left: 63, theme: "#b5179e", desc: "Primordial fissure of Icathia, hunger seeking to devour reality." },
  { id: "bandle-city", name: "Bandle City", top: 48, left: 41, theme: "#ff99c8", desc: "Elusive Spirit Realm paradise connected by invisible Bandleways." },
  { id: "runeterra", name: "Runeterra (Unbound)", top: 12, left: 50, theme: "#4361ee", desc: "Nomadic wanderers, World Runes, and cosmic celestial dragons." }
];

let _mapState = {
  scale: 1,
  x: 0,
  y: 0,
  isDragging: false,
  startX: 0,
  startY: 0,
  minScale: 0.75,
  maxScale: 3.5,
  selectedRegion: null
};

function renderInteractiveMap() {
  const container = document.getElementById('loreViewMap');
  if (!container) return;

  if (container.querySelector('#loreMapWrapper')) {
    setTimeout(() => applyMapTransform(false), 50);
    return;
  }

  const pinsHtml = LORE_MAP_PINS.map(p => {
    const regObj = LORE_REGIONS.find(r => r.id === p.id);
    const champCount = regObj ? regObj.champions.length : 0;
    const crestUrl = `assets/icons/crests/${p.id}.png`;

    return `
      <div class="lore-map-pin" id="mapPin_${p.id}" style="top: ${p.top}%; left: ${p.left}%; --pin-color: ${p.theme};" onclick="onMapPinClick('${p.id}', event)">
        <div class="lore-map-pin-pulse"></div>
        <div class="lore-map-pin-crest-wrap">
          <img src="${crestUrl}" alt="${p.name}" onerror="this.src='assets/icons/crests/runeterra.png'">
        </div>
        <span class="lore-map-pin-label">${p.name.toUpperCase()}</span>

        <div class="lore-map-pin-tooltip">
          <div class="lore-pin-tip-hdr">
            <img src="${crestUrl}" alt="${p.name}">
            <span>${p.name}</span>
          </div>
          <p>${p.desc}</p>
          <div class="lore-pin-tip-meta">${champCount} Champions &bull; Click to Explore</div>
        </div>
      </div>
    `;
  }).join('');

  const quickJumpChips = LORE_MAP_PINS.map(p => {
    return `
      <button type="button" class="lore-map-quick-chip" onclick="flyMapToRegion('${p.id}')" style="--chip-color: ${p.theme};">
        <img src="assets/icons/crests/${p.id}.png" alt="${p.name}">
        <span>${p.name}</span>
      </button>
    `;
  }).join('');

  container.innerHTML = `
    <div class="lore-map-wrapper" id="loreMapWrapper">
      <!-- Map Top Toolbar -->
      <div class="lore-map-toolbar">
        <div class="lore-map-title-row">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--gold-2)" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"></path><path d="M2 12h20"></path></svg>
          <span class="lore-map-title">INTERACTIVE MAP OF RUNETERRA</span>
          <span class="lore-map-badge">2048x2048 CARTOGRAPHY &bull; ZOOM &amp; DRAG</span>
        </div>

        <div class="lore-map-controls">
          <button type="button" class="lore-map-ctrl-btn" onclick="zoomMap(0.25)" title="Zoom In (+)">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
          </button>
          <button type="button" class="lore-map-ctrl-btn" onclick="zoomMap(-0.25)" title="Zoom Out (-)">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="5" y1="12" x2="19" y2="12"></line></svg>
          </button>
          <button type="button" class="lore-map-ctrl-btn" onclick="resetMapView()" title="Reset View Center">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"></path><path d="M3 3v5h5"></path></svg>
          </button>
          <button type="button" class="lore-map-ctrl-btn" onclick="toggleMapFullscreen()" title="Toggle Fullscreen">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"></path></svg>
          </button>
        </div>
      </div>

      <!-- Quick Region Selector Bar -->
      <div class="lore-map-quick-bar">
        ${quickJumpChips}
      </div>

      <!-- Interactive Viewport Canvas -->
      <div class="lore-map-viewport" id="loreMapViewport" onmousedown="onMapMouseDown(event)" onwheel="onMapWheel(event)">
        <div class="lore-map-canvas" id="loreMapCanvas">
          <img class="lore-map-img" src="assets/covers/runeterra-map.jpg" alt="Map of Runeterra" draggable="false" onerror="this.src='assets/covers/runeterra.jpg'">
          ${pinsHtml}
        </div>
      </div>

      <!-- Floating Region Detail Flyout / Inspector -->
      <div class="lore-map-inspector" id="loreMapInspector" style="display:none;">
        <div class="lore-map-inspector-close" onclick="closeMapInspector()">&times;</div>
        <div id="loreMapInspectorBody"></div>
      </div>
    </div>
  `;

  setTimeout(initMapEvents, 50);
}

let _mapEventsAttached = false;
function initMapEvents() {
  const viewport = document.getElementById('loreMapViewport');
  if (!viewport) return;

  if (!_mapEventsAttached) {
    window.addEventListener('mousemove', onMapMouseMove);
    window.addEventListener('mouseup', onMapMouseUp);
    _mapEventsAttached = true;
  }

  resetMapView();
}

function applyMapTransform(smooth = false) {
  const canvas = document.getElementById('loreMapCanvas');
  if (!canvas) return;
  canvas.style.transition = smooth ? 'transform 0.4s cubic-bezier(0.2, 0.8, 0.2, 1)' : 'none';
  canvas.style.transform = `translate(${_mapState.x}px, ${_mapState.y}px) scale(${_mapState.scale})`;
}

function clampMapBounds() {
  const viewport = document.getElementById('loreMapViewport');
  if (!viewport) return;

  const vpW = viewport.clientWidth || 980;
  const vpH = viewport.clientHeight || 640;
  const mapW = 2048 * _mapState.scale;
  const mapH = 2048 * _mapState.scale;

  const marginX = Math.min(160, vpW * 0.2);
  const marginY = Math.min(160, vpH * 0.2);

  if (mapW <= vpW) {
    _mapState.x = (vpW - mapW) / 2;
  } else {
    const minX = vpW - mapW - marginX;
    const maxX = marginX;
    _mapState.x = Math.max(minX, Math.min(maxX, _mapState.x));
  }

  if (mapH <= vpH) {
    _mapState.y = (vpH - mapH) / 2;
  } else {
    const minY = vpH - mapH - marginY;
    const maxY = marginY;
    _mapState.y = Math.max(minY, Math.min(maxY, _mapState.y));
  }
}

function onMapMouseDown(e) {
  if (e.target.closest('.lore-map-pin')) return;
  _mapState.isDragging = true;
  _mapState.startX = e.clientX - _mapState.x;
  _mapState.startY = e.clientY - _mapState.y;
  const viewport = document.getElementById('loreMapViewport');
  if (viewport) viewport.style.cursor = 'grabbing';
}

function onMapMouseMove(e) {
  if (!_mapState.isDragging) return;
  _mapState.x = e.clientX - _mapState.startX;
  _mapState.y = e.clientY - _mapState.startY;
  clampMapBounds();
  applyMapTransform(false);
}

function onMapMouseUp() {
  if (_mapState.isDragging) {
    _mapState.isDragging = false;
    const viewport = document.getElementById('loreMapViewport');
    if (viewport) viewport.style.cursor = 'grab';
  }
}

function onMapWheel(e) {
  e.preventDefault();
  const viewport = document.getElementById('loreMapViewport');
  if (!viewport) return;

  const rect = viewport.getBoundingClientRect();
  const mouseX = e.clientX - rect.left;
  const mouseY = e.clientY - rect.top;

  const delta = e.deltaY < 0 ? 0.2 : -0.2;
  const newScale = Math.max(_mapState.minScale, Math.min(_mapState.maxScale, _mapState.scale + delta));

  if (newScale !== _mapState.scale) {
    const scaleRatio = newScale / _mapState.scale;
    _mapState.x = mouseX - (mouseX - _mapState.x) * scaleRatio;
    _mapState.y = mouseY - (mouseY - _mapState.y) * scaleRatio;
    _mapState.scale = newScale;
    clampMapBounds();
    applyMapTransform(false);
  }
}

function zoomMap(delta) {
  const viewport = document.getElementById('loreMapViewport');
  if (!viewport) return;
  const centerX = viewport.clientWidth / 2;
  const centerY = viewport.clientHeight / 2;

  const newScale = Math.max(_mapState.minScale, Math.min(_mapState.maxScale, _mapState.scale + delta));
  const scaleRatio = newScale / _mapState.scale;

  _mapState.x = centerX - (centerX - _mapState.x) * scaleRatio;
  _mapState.y = centerY - (centerY - _mapState.y) * scaleRatio;
  _mapState.scale = newScale;
  clampMapBounds();
  applyMapTransform(true);
}

function resetMapView() {
  const viewport = document.getElementById('loreMapViewport');
  if (!viewport) return;

  const vpW = viewport.clientWidth || 980;
  const vpH = viewport.clientHeight || 640;

  const scaleX = vpW / 2048;
  const scaleY = vpH / 2048;
  const fitScale = Math.max(0.48, Math.min(1.2, Math.max(scaleX, scaleY) * 1.12));

  _mapState.minScale = Math.max(0.35, Math.min(scaleX, scaleY) * 0.85);
  _mapState.maxScale = 3.5;
  _mapState.scale = fitScale;
  _mapState.x = (vpW - 2048 * _mapState.scale) / 2;
  _mapState.y = (vpH - 2048 * _mapState.scale) / 2;
  clampMapBounds();
  applyMapTransform(true);
}

function flyMapToRegion(regionId) {
  const pin = LORE_MAP_PINS.find(p => p.id === regionId);
  const viewport = document.getElementById('loreMapViewport');
  if (!pin || !viewport) return;

  const targetScale = 1.7;
  const pinPixelX = (pin.left / 100) * 2048;
  const pinPixelY = (pin.top / 100) * 2048;

  const centerX = viewport.clientWidth / 2;
  const centerY = viewport.clientHeight / 2;

  _mapState.scale = targetScale;
  _mapState.x = centerX - pinPixelX * targetScale;
  _mapState.y = centerY - pinPixelY * targetScale;

  clampMapBounds();
  applyMapTransform(true);
  openMapInspector(regionId);
}

function onMapPinClick(regionId, event) {
  if (event) event.stopPropagation();
  flyMapToRegion(regionId);
}

function openMapInspector(regionId) {
  const r = LORE_REGIONS.find(x => x.id === regionId);
  const inspector = document.getElementById('loreMapInspector');
  const body = document.getElementById('loreMapInspectorBody');
  if (!r || !inspector || !body) return;

  const patch = getLoreDDragonPatch();
  const previewChamps = r.champions.slice(0, 6).map(cId => {
    const iconUrl = `https://ddragon.leagueoflegends.com/cdn/${patch}/img/champion/${cId}.png`;
    return `
      <div class="lore-map-insp-champ" onclick="openChampionBiographyModal('${cId}')" title="${cId}">
        <img src="${iconUrl}" alt="${cId}" onerror="this.src='assets/app.png'">
        <span>${cId}</span>
      </div>
    `;
  }).join('');

  body.innerHTML = `
    <div class="lore-map-insp-cover" style="background-image: linear-gradient(180deg, rgba(1,10,19,0.2) 0%, rgba(1,10,19,0.95) 100%), url('${r.cover}');">
      <img src="${r.crest}" alt="${r.name}" class="lore-map-insp-crest">
      <div>
        <h3 class="lore-map-insp-name">${r.name}</h3>
        <span class="lore-map-insp-sub">${r.subtitle}</span>
      </div>
    </div>
    <div class="lore-map-insp-details">
      <p class="lore-map-insp-overview">${r.overview.substring(0, 180)}...</p>
      
      <div class="lore-map-insp-meta-row">
        <div><b>CAPITAL:</b> ${r.capital.split('/')[0]}</div>
        <div><b>GOVERNANCE:</b> ${r.ruler.split('&')[0]}</div>
      </div>

      <div class="lore-map-insp-champs-label">AFFILIATED CHAMPIONS (${r.champions.length})</div>
      <div class="lore-map-insp-champs-grid">
        ${previewChamps}
      </div>

      <button type="button" class="lore-map-insp-btn" onclick="openRegionDetailModal('${r.id}')">
        OPEN FULL REGIONAL INTEL &rarr;
      </button>
    </div>
  `;

  inspector.style.display = 'block';
}

function closeMapInspector() {
  const inspector = document.getElementById('loreMapInspector');
  if (inspector) inspector.style.display = 'none';
}

function toggleMapFullscreen() {
  const wrap = document.getElementById('loreMapWrapper');
  if (!wrap) return;
  wrap.classList.toggle('is-fullscreen');
  setTimeout(resetMapView, 100);
}

// ============================================================================
// OFFICIAL COMICS & GRAPHIC NOVELS LIBRARY
// ============================================================================

const LORE_COMICS = [
  {
    id: "ashe-warmother",
    title: "Ashe: Warmother",
    subtitle: "The Frozen Origin of the Frost Archer",
    author: "Odin Austin Shafer & Nina Vakueva",
    publisher: "Marvel Entertainment & Riot Games",
    issuesCount: 4,
    region: "freljord",
    cover: "assets/covers/freljord.jpg",
    tag: "Marvel 4-Issue Series",
    synopsis: "Raised in the savage, unforgiving north, Ashe is the daughter of a Gurn mother fanatically seeking the mythic Throne of Avarosa. When calamity strikes their impoverished tribe, young Ashe inherits the role of leader. Arming herself with the sacred True Ice bow, she embarks on an epic quest to bring peace to the fractured northern lands.",
    chapters: [
      { num: 1, title: "The Path of the Frost", desc: "The dying winter forces Ashe's tribe into desperate raids against hostile Frostguard clans." },
      { num: 2, title: "Blood and Ice", desc: "Betrayal strikes from within as Ashe's mother leads the warriors into an icy canyon ambush." },
      { num: 3, title: "The Frost Priestess's Shadow", desc: "Ashe discovers the frozen cairn of ancient Avarosa and claims the bow of True Ice." },
      { num: 4, title: "Warmother of the Avarosans", desc: "Ashe unites rival clans under her banner, founding the legendary Avarosan confederacy." }
    ]
  },
  {
    id: "lux",
    title: "Lux",
    subtitle: "The Secret Radiance of Demacia",
    author: "John O'Bryan & Billy Tan",
    publisher: "Marvel Entertainment & Riot Games",
    issuesCount: 5,
    region: "demacia",
    cover: "assets/covers/demacia.jpg",
    tag: "Marvel 5-Issue Series",
    synopsis: "In the shining kingdom of Demacia, magic is outlawed and violently repressed by the Mageseeker Order. Young noblewoman Luxanna Crownguard struggles to conceal her growing solar powers from her brother Garen. Drawn to the capital's deepest dungeons, she meets Sylas of Dregbourn, whose radical philosophies spark a cataclysmic rebellion.",
    chapters: [
      { num: 1, title: "The Radiant Secret", desc: "Lux struggles with uncontrollable light magic amidst Demacia's strict anti-mage decrees." },
      { num: 2, title: "Words in the Dark", desc: "Lux secretly visits the imprisoned mage Sylas, learning forbidden truths about magic." },
      { num: 3, title: "The Petricite Awakening", desc: "Sylas manipulates Lux into bringing him ancient manuscripts describing petricite energy storage." },
      { num: 4, title: "Chains Broken", desc: "On the execution scaffold, Sylas absorbs Lux's radiance to shatter his petricite cuffs." },
      { num: 5, title: "A Kingdom Divided", desc: "Sylas leads a bloody uprising, forcing Lux to choose between family duty and magical freedom." }
    ]
  },
  {
    id: "zed",
    title: "Zed",
    subtitle: "Shadows, Honor, and The Golden Demon",
    author: "John O'Bryan & Edgar Salazar",
    publisher: "Marvel Entertainment & Riot Games",
    issuesCount: 6,
    region: "ionia",
    cover: "assets/covers/ionia.jpg",
    tag: "Marvel 6-Issue Series",
    synopsis: "The psychopathic stage-sorcerer Khada Jhin has escaped from his Ionian prison cell, orchestrating gruesome artistic murders across Valoran. Zed, Master of the Order of Shadow, is forced to ally with his bitter estranged brother Shen, the Eye of Twilight, confronting the dark sacrifice that tore the Kinkou monastery apart.",
    chapters: [
      { num: 1, title: "The Golden Demon Awakes", desc: "Khada Jhin stages a horrific theatrical murder, sending shockwaves through the First Lands." },
      { num: 2, title: "Kinkou and Shadow", desc: "Zed and Shen meet under armed truce, putting aside years of hatred to hunt Jhin." },
      { num: 3, title: "The Trap in Piltover", desc: "The pursuit leads to Piltover, where Jhin weaves hextech tripwires and explosive traps." },
      { num: 4, title: "Ghosts of the Past", desc: "Akali intervenes, questioning Zed's true motives and the secret death of Master Kusho." },
      { num: 5, title: "The Final Performance", desc: "A deadly rooftop showdown against Jhin's mechanical whispers and sniper bullets." },
      { num: 6, title: "The Truth of Kusho", desc: "The shocking revelation regarding Kusho's fate and Zed's ultimate sacrifice for Ionia." }
    ]
  },
  {
    id: "darius-blood-of-noxus",
    title: "Darius: Blood of Noxus",
    subtitle: "The Hand of the Empire in Battle",
    author: "Riot Narrative Team",
    publisher: "Riot Games",
    issuesCount: 1,
    region: "noxus",
    cover: "assets/covers/noxus.jpg",
    tag: "Noxian Graphic Novel",
    synopsis: "A visceral look into the brutal philosophy of Noxus. Darius leads the Trifarian Legion to suppress a rebellion led by an old comrade from the southern campaigns, demonstrating that in Noxus, personal sentiment can never outweigh the survival and strength of the empire.",
    chapters: [
      { num: 1, title: "Blood of Noxus", desc: "Complete canonical graphic novel of Darius's campaign on the northern border." }
    ]
  },
  {
    id: "ryze-the-burning-lands",
    title: "Ryze: The Burning Lands",
    subtitle: "The Solitary Vigil for the World Runes",
    author: "Riot Narrative Team",
    publisher: "Riot Games",
    issuesCount: 1,
    region: "runeterra",
    cover: "assets/covers/shurima.jpg",
    tag: "Archmage Chronicle",
    synopsis: "Centuries of wandering have hardened the archmage Ryze. In the burning deserts of ancient Shurima, Ryze hunts a rogue World Rune unearthed by greedy prospectors, fighting against his own inner desire to wield the ultimate magic of creation.",
    chapters: [
      { num: 1, title: "The Burning Lands", desc: "Ryze confronts raiders and ancient arcane anomalies to secure an apocalyptic shard." }
    ]
  },
  {
    id: "miss-fortune-fortune-smiles",
    title: "Miss Fortune: Fortune Smiles",
    subtitle: "Queen of the Bilgewater Slaughter Docks",
    author: "Riot Narrative Team",
    publisher: "Riot Games",
    issuesCount: 1,
    region: "bilgewater",
    cover: "assets/covers/bilgewater.jpg",
    tag: "Pirate Graphic Novel",
    synopsis: "In the chaotic aftermath of Gangplank's apparent death, Sarah Fortune must defend her newly claimed crown from cutthroat mutineers, corrupt harbor masters, and deadly deep-sea sea monster cultists.",
    chapters: [
      { num: 1, title: "Fortune Smiles", desc: "Sarah Fortune unleashes dual shock pistols in a bloody dockside confrontation." }
    ]
  },
  {
    id: "varus-heartlight",
    title: "Varus: Heartlight",
    subtitle: "Two Mortal Souls, One Darkin Weapon",
    author: "Riot Narrative Team",
    publisher: "Riot Games",
    issuesCount: 1,
    region: "ionia",
    cover: "assets/covers/ionia.jpg",
    tag: "Darkin Romance & Tragedy",
    synopsis: "During the Noxian invasion of Ionia, the hunters Valmar and Kai fight side-by-side to defend their temple. When Kai is mortally wounded, Valmar carries him into the forbidden subterranean well of Pallas, fusing their boundless love with the ancient Darkin archer Varus.",
    chapters: [
      { num: 1, title: "Heartlight", desc: "The tragic transformation and tri-partite consciousness of Varus, Valmar, and Kai." }
    ]
  },
  {
    id: "kda-harmonies",
    title: "K/DA: Harmonies",
    subtitle: "The Global Pop Sensation Behind the Music",
    author: "Riot Music & Narrative",
    publisher: "Riot Games",
    issuesCount: 5,
    region: "runeterra",
    cover: "assets/covers/runeterra.jpg",
    tag: "Music Universe Webcomic",
    synopsis: "Go behind the velvet curtains of the chart-topping pop group K/DA. Experience Ahri's artistic direction, Akali's underground rap roots, Evelynn's high-fashion demands, Kai'Sa's choreography mastery, and guest singer Seraphine's rise to stardom.",
    chapters: [
      { num: 1, title: "Akali: True Beats", desc: "Akali explores neon night markets seeking inspiration for new rap verses." },
      { num: 2, title: "Seraphine: Big Dreams", desc: "Indie bedroom artist Seraphine gets a surprise studio invitation from K/DA." },
      { num: 3, title: "Evelynn: Villain", desc: "Evelynn commands high-fashion runway shows and luxury limousines." },
      { num: 4, title: "Kai'Sa: Drum Go Dum", desc: "Kai'Sa leads intense choreography rehearsals in Seoul and Shanghai." },
      { num: 5, title: "Ahri: I'LL SHOW YOU", desc: "The group unites on the world stage for the premiere of the ALL OUT EP." }
    ]
  },
  {
    id: "nami-into-the-abyss",
    title: "Nami: Into the Abyss",
    subtitle: "The Tidecaller's Perilous Descent",
    author: "Riot Narrative Team",
    publisher: "Riot Games",
    issuesCount: 1,
    region: "runeterra",
    cover: "assets/covers/runeterra.jpg",
    tag: "Oceanic Quest",
    synopsis: "When the Marai tribe's protective moonstone begins to fade, Nami dives into the terrifying oceanic abyss to retrieve the abyssal pearl, facing nightmarish sea leviathans before journeying to the dry lands of Mount Targon.",
    chapters: [
      { num: 1, title: "Into the Abyss", desc: "Nami claims the Tidecaller's staff and braves deep ocean terrors." }
    ]
  },
  {
    id: "paint-the-town",
    title: "Ziggs & Jinx: Paint the Town",
    subtitle: "An Explosive Zaunite Friendship",
    author: "Riot Narrative Team",
    publisher: "Riot Games",
    issuesCount: 1,
    region: "zaun",
    cover: "assets/covers/zaun.jpg",
    tag: "Chaotic Comedy",
    synopsis: "When the hexplosive Yordle Ziggs accidentally crosses paths with Jinx in the back alleys of Zaun, the duo team up for a chaotic, neon-sprayed night of property damage across upper Piltover's snootiest towers.",
    chapters: [
      { num: 1, title: "Paint the Town", desc: "Jinx and Ziggs build the biggest, loudest hextech firework display in history." }
    ]
  }
];

let _loreComicFilter = 'all';

function setLoreComicFilter(filterKey) {
  _loreComicFilter = filterKey;
  renderLoreComics();
}

function getLoreComicCatalog() {
  if (typeof OFFICIAL_COMICS_DATABASE !== 'undefined' && Array.isArray(OFFICIAL_COMICS_DATABASE) && OFFICIAL_COMICS_DATABASE.length > 0) {
    return OFFICIAL_COMICS_DATABASE;
  }
  return (typeof LORE_COMICS !== 'undefined') ? LORE_COMICS : [];
}

function renderLoreComics() {
  const container = document.getElementById('loreViewComics');
  if (!container) return;

  const catalog = getLoreComicCatalog();
  const marvelCount = catalog.filter(c => c.tag && c.tag.toLowerCase().includes('marvel')).length;
  const seriesCount = catalog.filter(c => c.issuesCount > 1).length;
  const singleCount = catalog.filter(c => c.issuesCount === 1).length;

  const filteredComics = catalog.filter(c => {
    if (_loreComicFilter === 'marvel') return c.tag && c.tag.toLowerCase().includes('marvel');
    if (_loreComicFilter === 'series') return c.issuesCount > 1;
    if (_loreComicFilter === 'single') return c.issuesCount === 1;
    return true;
  });

  const cardsHtml = filteredComics.map(c => {
    const totalPages = (c.issues && c.issues.length > 0)
      ? c.issues.reduce((sum, iss) => sum + (iss.pageCount || (iss.pages ? iss.pages.length : 0)), 0)
      : 0;

    const pageBadge = totalPages > 0 ? ` &bull; ${totalPages} Pages` : '';

    return `
      <div class="lore-comic-card" onclick="openComicModal('${c.id}')">
        <div class="lore-comic-cover" style="background-image: url('${c.cover}');">
          <span class="lore-comic-tag">${c.tag}</span>
          <img src="assets/icons/crests/${c.region}.png" class="lore-comic-crest" alt="${c.region}">
        </div>
        <div class="lore-comic-content">
          <h3 class="lore-comic-title">${c.title}</h3>
          <div class="lore-comic-sub">${c.subtitle}</div>
          <div class="lore-comic-creator">By ${c.author}</div>
          <p class="lore-comic-synopsis">${c.synopsis}</p>
          <div class="lore-comic-footer">
            <span class="lore-comic-issues-badge">${c.issuesCount} Issue${c.issuesCount > 1 ? 's' : ''}${pageBadge}</span>
            <div class="lore-comic-card-btns">
              <button type="button" class="lore-comic-read-btn" onclick="event.stopPropagation(); openComicReader('${c.id}', 1)" title="Start reading in client">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" style="vertical-align:-1px;margin-right:4px;"><polygon points="5 3 19 12 5 21 5 3"></polygon></svg>
                READ NOW
              </button>
              <button type="button" class="lore-comic-issues-btn" onclick="event.stopPropagation(); openComicModal('${c.id}')" title="Inspect issues &amp; details">
                ISSUES &rarr;
              </button>
            </div>
          </div>
        </div>
      </div>
    `;
  }).join('');

  container.innerHTML = `
    <div class="lore-view-header-strip">
      <button type="button" class="lore-hub-back-chip" onclick="switchLoreSubTab('hub')">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><line x1="19" y1="12" x2="5" y2="12"></line><polyline points="12 19 5 12 12 5"></polyline></svg>
        <span>OVERVIEW HUB</span>
      </button>
      <div class="lore-view-summary-tag">14 OFFICIAL SERIES &bull; 40 DIGITAL ISSUES &bull; IN-CLIENT HD READER</div>
    </div>

    <div class="lore-comic-filter-bar">
      <button type="button" class="lore-comic-pill ${_loreComicFilter === 'all' ? 'active' : ''}" onclick="setLoreComicFilter('all')">ALL COMICS (${catalog.length})</button>
      <button type="button" class="lore-comic-pill ${_loreComicFilter === 'marvel' ? 'active' : ''}" onclick="setLoreComicFilter('marvel')">MARVEL SERIES (${marvelCount})</button>
      <button type="button" class="lore-comic-pill ${_loreComicFilter === 'series' ? 'active' : ''}" onclick="setLoreComicFilter('series')">MINISERIES (${seriesCount})</button>
      <button type="button" class="lore-comic-pill ${_loreComicFilter === 'single' ? 'active' : ''}" onclick="setLoreComicFilter('single')">GRAPHIC NOVELS (${singleCount})</button>
    </div>

    <div class="lore-comics-grid">
      ${cardsHtml}
    </div>
  `;
}

const COMIC_ID_ALIASES = {
  'ashe-warmother': 'ashewarmother',
  'darius-blood-of-noxus': 'darius',
  'ryze-the-burning-lands': 'ryze',
  'miss-fortune-fortune-smiles': 'missfortune',
  'varus-heartlight': 'varus',
  'kda-harmonies': 'kdacomic',
  'paint-the-town': 'jinx-ziggs',
  'nami-into-the-abyss': 'nami',
  'sentinels-of-light': 'sentinelsoflight'
};

function resolveComicFromCatalog(comicId) {
  const catalog = getLoreComicCatalog();
  const aliasId = COMIC_ID_ALIASES[comicId] || comicId;
  const normTarget = String(aliasId || '').toLowerCase().replace(/[^a-z0-9]/g, '');

  let comic = catalog.find(c => c.id === comicId || c.id === aliasId);
  if (!comic) {
    comic = catalog.find(c => {
      const normC = String(c.id || '').toLowerCase().replace(/[^a-z0-9]/g, '');
      return normC === normTarget || normC.includes(normTarget) || normTarget.includes(normC);
    });
  }

  // Fallback to OFFICIAL_COMICS_DATABASE directly
  if ((!comic || !comic.issues || comic.issues.length === 0) && typeof OFFICIAL_COMICS_DATABASE !== 'undefined') {
    comic = OFFICIAL_COMICS_DATABASE.find(c => {
      const normC = String(c.id || '').toLowerCase().replace(/[^a-z0-9]/g, '');
      return c.id === comicId || c.id === aliasId || normC === normTarget || normC.includes(normTarget) || normTarget.includes(normC);
    });
  }

  return comic;
}

function openComicModal(comicId) {
  const c = resolveComicFromCatalog(comicId);
  if (!c) return;

  const modal = document.getElementById('loreModal');
  const title = document.getElementById('loreModalTitle');
  const body = document.getElementById('loreModalBody');
  if (!modal || !body) return;

  if (title) title.innerText = `${c.title.toUpperCase()} — GRAPHIC NOVEL ARCHIVE`;

  const issuesList = (c.issues && c.issues.length > 0)
    ? c.issues
    : (c.chapters || []).map((ch, idx) => ({ num: ch.num || (idx + 1), title: ch.title, pageCount: 0 }));

  const issuesHtml = issuesList.map(iss => {
    const pageCountText = iss.pageCount ? `${iss.pageCount} Pages` : 'Complete Edition';
    return `
      <div class="lore-comic-chapter-card" onclick="closeLoreModal(); openComicReader('${c.id}', ${iss.num});" style="cursor:pointer;" title="Read ${iss.title} in HD Reader">
        <div class="lore-chapter-badge">ISSUE #${iss.num}</div>
        <div class="lore-chapter-info">
          <div class="lore-chapter-info-top">
            <h4 class="lore-chapter-title">${iss.title}</h4>
            <span class="lore-issue-pages-pill">${pageCountText}</span>
          </div>
          <p class="lore-chapter-desc">${iss.description || (iss.desc ? iss.desc : 'Official canonical digital edition published by Riot Games.')}</p>
        </div>
        <button type="button" class="lore-chapter-read-action-btn" onclick="event.stopPropagation(); closeLoreModal(); openComicReader('${c.id}', ${iss.num});">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><polygon points="5 3 19 12 5 21 5 3"></polygon></svg>
          <span>READ</span>
        </button>
      </div>
    `;
  }).join('');

  body.innerHTML = `
    <div class="lore-comic-reader-hero" style="background-image: linear-gradient(180deg, rgba(1,10,19,0.3) 0%, rgba(1,10,19,0.98) 100%), url('${c.cover}');">
      <span class="lore-comic-tag" style="margin-bottom:12px;">${c.tag}</span>
      <h1 class="lore-reader-title">${c.title}</h1>
      <div class="lore-reader-sub">${c.subtitle}</div>
      <div class="lore-reader-meta">
        <span>Created by: ${c.author}</span> &bull; 
        <span>Publisher: ${c.publisher}</span> &bull;
        <span>Region: ${c.region.toUpperCase()}</span>
      </div>
      <div class="lore-comic-hero-actions" style="margin-top:16px;">
        <button type="button" class="lore-btn-primary" onclick="closeLoreModal(); openComicReader('${c.id}', 1);">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" style="vertical-align:-1px;margin-right:5px;"><polygon points="5 3 19 12 5 21 5 3"></polygon></svg>
          <span>START READING (ISSUE #1)</span>
        </button>
      </div>
    </div>

    <div class="lore-comic-reader-body">
      <div class="lore-comic-synopsis-box">
        <div class="lore-section-label">SERIES SYNOPSIS</div>
        <p class="lore-comic-long-synopsis">${c.synopsis}</p>
      </div>

      <div class="lore-section-label" style="margin-top:20px;">AVAILABLE ISSUES &amp; CHAPTERS (${issuesList.length})</div>
      <div class="lore-chapters-list">
        ${issuesHtml}
      </div>
    </div>
  `;

  modal.classList.add('active', 'open');
  modal.style.display = 'flex';
}

// ============================================================================
// IN-CLIENT COMIC & GRAPHIC NOVEL READER ENGINE
// ============================================================================

let _comicReaderState = {
  comic: null,
  currentIssueIndex: 0,
  currentPageIndex: 0,
  readingMode: 'paginated', // 'paginated' or 'vertical'
  fitMode: 'fit-width',     // 'fit-width' or 'fit-height'
  isFullscreen: false,
  keydownHandler: null
};

function openComicReader(comicId, issueSlugOrNum = 1) {
  const comic = resolveComicFromCatalog(comicId);
  if (!comic || !comic.issues || comic.issues.length === 0) {
    if (typeof showCustomToast === 'function') {
      showCustomToast('Comic issue data currently unavailable.', 'warning');
    }
    return;
  }

  _comicReaderState.comic = comic;

  // Resolve issue index flexibly (handles numbers, numeric strings '1', or full slugs)
  let issueIdx = 0;
  if (typeof issueSlugOrNum === 'number') {
    issueIdx = Math.max(0, Math.min(comic.issues.length - 1, issueSlugOrNum - 1));
  } else if (typeof issueSlugOrNum === 'string') {
    const parsed = parseInt(issueSlugOrNum, 10);
    if (!isNaN(parsed) && String(parsed) === issueSlugOrNum.trim()) {
      issueIdx = Math.max(0, Math.min(comic.issues.length - 1, parsed - 1));
    } else {
      const foundIdx = comic.issues.findIndex(iss => 
        iss.slug === issueSlugOrNum || 
        (iss.slug && iss.slug.endsWith(issueSlugOrNum)) ||
        (iss.title && iss.title.toLowerCase().includes(issueSlugOrNum.toLowerCase())) ||
        (iss.num && String(iss.num) === issueSlugOrNum)
      );
      if (foundIdx !== -1) issueIdx = foundIdx;
    }
  }
  _comicReaderState.currentIssueIndex = issueIdx;
  _comicReaderState.currentPageIndex = 0;

  const modal = document.getElementById('comicReaderModal');
  if (!modal) return;

  // Update header info
  const seriesTitleEl = document.getElementById('comicReaderSeriesTitle');
  if (seriesTitleEl) seriesTitleEl.textContent = comic.title.toUpperCase();

  // Populate issue select dropdown
  const issueSelect = document.getElementById('comicReaderIssueSelect');
  if (issueSelect) {
    issueSelect.innerHTML = comic.issues.map((iss, idx) => {
      const pCount = iss.pageCount || (iss.pages ? iss.pages.length : 0);
      return `<option value="${idx}" ${idx === issueIdx ? 'selected' : ''}>${iss.title} (${pCount} Pages)</option>`;
    }).join('');
    issueSelect.style.display = comic.issues.length > 1 ? 'inline-block' : 'none';
  }

  // Update active reading mode buttons
  updateComicModeButtons();

  // Render current issue pages
  renderComicReaderCurrentIssue();

  // Open modal
  modal.classList.add('active', 'open');
  modal.style.display = 'flex';

  // Attach keyboard controls
  setupComicReaderKeyboard();
}

function closeComicReader() {
  const modal = document.getElementById('comicReaderModal');
  if (modal) {
    modal.classList.remove('active', 'open');
    modal.style.display = 'none';
  }

  // Exit fullscreen if active
  if (document.fullscreenElement) {
    try { document.exitFullscreen(); } catch (e) {}
  }
  _comicReaderState.isFullscreen = false;

  // Detach keydown
  if (_comicReaderState.keydownHandler) {
    document.removeEventListener('keydown', _comicReaderState.keydownHandler);
    _comicReaderState.keydownHandler = null;
  }
}

function onComicReaderIssueChange(val) {
  const idx = parseInt(val, 10);
  if (!isNaN(idx) && _comicReaderState.comic && _comicReaderState.comic.issues[idx]) {
    _comicReaderState.currentIssueIndex = idx;
    _comicReaderState.currentPageIndex = 0;
    renderComicReaderCurrentIssue();
  }
}

function setComicReadingMode(mode) {
  _comicReaderState.readingMode = mode;
  updateComicModeButtons();
  renderComicReaderCurrentIssue();
}

function updateComicModeButtons() {
  const pagBtn = document.getElementById('comicModePaginatedBtn');
  const vertBtn = document.getElementById('comicModeVerticalBtn');
  const pagControls = document.getElementById('comicReaderPaginationControls');
  const floatingPrev = document.getElementById('comicFloatingPrev');
  const floatingNext = document.getElementById('comicFloatingNext');
  const isPag = (_comicReaderState.readingMode === 'paginated');

  if (pagBtn) pagBtn.classList.toggle('active', isPag);
  if (vertBtn) vertBtn.classList.toggle('active', !isPag);
  if (pagControls) pagControls.style.display = isPag ? 'flex' : 'none';
  if (floatingPrev) floatingPrev.style.display = isPag ? 'flex' : 'none';
  if (floatingNext) floatingNext.style.display = isPag ? 'flex' : 'none';
}

function toggleComicFitMode() {
  _comicReaderState.fitMode = (_comicReaderState.fitMode === 'fit-width') ? 'fit-height' : 'fit-width';
  const inner = document.getElementById('comicViewportInner');
  if (inner) {
    inner.classList.toggle('fit-height', _comicReaderState.fitMode === 'fit-height');
  }
}

function toggleComicFullscreen() {
  const modal = document.getElementById('comicReaderModal');
  if (!modal) return;

  if (!document.fullscreenElement) {
    if (modal.requestFullscreen) {
      modal.requestFullscreen().catch(() => {});
    }
    _comicReaderState.isFullscreen = true;
  } else {
    if (document.exitFullscreen) {
      document.exitFullscreen().catch(() => {});
    }
    _comicReaderState.isFullscreen = false;
  }
}

function renderComicReaderCurrentIssue() {
  const comic = _comicReaderState.comic;
  if (!comic) return;

  const issue = comic.issues[_comicReaderState.currentIssueIndex];
  if (!issue) return;

  const issueTitleEl = document.getElementById('comicReaderIssueTitle');
  if (issueTitleEl) issueTitleEl.textContent = issue.title;

  const pages = issue.pages || [];
  const totalPages = pages.length;
  const inner = document.getElementById('comicViewportInner');
  const indicator = document.getElementById('comicPageIndicator');
  const floatingPrev = document.getElementById('comicFloatingPrev');
  const floatingNext = document.getElementById('comicFloatingNext');
  const thumbTrack = document.getElementById('comicThumbnailsTrack');

  if (!inner) return;

  if (totalPages === 0) {
    inner.innerHTML = `
      <div class="comic-empty-state">
        <img src="${comic.cover}" class="comic-empty-cover" alt="${issue.title}">
        <h3>${issue.title}</h3>
        <p>${issue.description || 'Digital pages are being loaded from the official archive.'}</p>
      </div>
    `;
    if (indicator) indicator.textContent = '0 / 0';
    if (thumbTrack) thumbTrack.innerHTML = '';
    return;
  }

  // Ensure current page is in bounds
  if (_comicReaderState.currentPageIndex >= totalPages) {
    _comicReaderState.currentPageIndex = totalPages - 1;
  }
  if (_comicReaderState.currentPageIndex < 0) {
    _comicReaderState.currentPageIndex = 0;
  }

  const curIdx = _comicReaderState.currentPageIndex;

  if (_comicReaderState.readingMode === 'paginated') {
    const curPage = pages[curIdx];
    const fitClass = (_comicReaderState.fitMode === 'fit-height') ? 'fit-height' : '';

    inner.className = `comic-viewport-inner paginated-mode ${fitClass}`;
    inner.innerHTML = `
      <div class="comic-single-page-wrap" onclick="handleComicPageClick(event)">
        <img class="comic-page-img" src="${curPage.uri}" alt="Page ${curIdx + 1}" onerror="this.onerror=null; if('${curPage.uri2x}') this.src='${curPage.uri2x}';">
        <div class="comic-page-number-pill">PAGE ${curIdx + 1} OF ${totalPages}</div>
      </div>
    `;

    if (indicator) indicator.textContent = `${curIdx + 1} / ${totalPages}`;
    const isVeryFirst = (curIdx === 0 && _comicReaderState.currentIssueIndex === 0);
    const isVeryLast = (curIdx === totalPages - 1 && _comicReaderState.currentIssueIndex === comic.issues.length - 1);
    if (floatingPrev) floatingPrev.style.opacity = isVeryFirst ? '0.3' : '1';
    if (floatingNext) floatingNext.style.opacity = isVeryLast ? '0.3' : '1';
  } else {
    // Vertical Webtoon Mode
    inner.className = 'comic-viewport-inner vertical-mode';
    inner.innerHTML = `
      <div class="comic-vertical-stream">
        ${pages.map((p, idx) => `
          <div class="comic-vertical-page-card" id="comicPageItem_${idx}">
            <img class="comic-page-img" src="${p.uri}" loading="lazy" alt="Page ${idx + 1}" onerror="this.onerror=null; if('${p.uri2x}') this.src='${p.uri2x}';">
            <div class="comic-page-number-pill">PAGE ${idx + 1}</div>
          </div>
        `).join('')}
      </div>
    `;
    if (indicator) indicator.textContent = `${totalPages} Pages (Scroll)`;
  }

  // Render Thumbnails
  if (thumbTrack) {
    thumbTrack.innerHTML = pages.map((p, idx) => {
      const isActive = (idx === curIdx);
      return `
        <button type="button" class="comic-thumb-btn ${isActive ? 'active' : ''}" onclick="goToComicPage(${idx})" title="Go to Page ${idx + 1}">
          <img src="${p.uri}" alt="Thumb ${idx + 1}" loading="lazy">
          <span class="comic-thumb-num">${idx + 1}</span>
        </button>
      `;
    }).join('');

    // Scroll active thumbnail into view
    const activeThumb = thumbTrack.children[curIdx];
    if (activeThumb) {
      activeThumb.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
    }
  }
}

function handleComicPageClick(e) {
  // Click on the right half goes next, left half goes prev
  const rect = e.currentTarget.getBoundingClientRect();
  const clickX = e.clientX - rect.left;
  if (clickX > rect.width * 0.6) {
    nextComicPage();
  } else if (clickX < rect.width * 0.4) {
    prevComicPage();
  }
}

function nextComicPage() {
  const comic = _comicReaderState.comic;
  if (!comic) return;
  const issue = comic.issues[_comicReaderState.currentIssueIndex];
  if (!issue || !issue.pages) return;

  if (_comicReaderState.readingMode === 'paginated') {
    if (_comicReaderState.currentPageIndex < issue.pages.length - 1) {
      _comicReaderState.currentPageIndex++;
      renderComicReaderCurrentIssue();
      scrollToReaderTop();
    } else if (_comicReaderState.currentIssueIndex < comic.issues.length - 1) {
      // Prompt / auto advance to next issue
      _comicReaderState.currentIssueIndex++;
      _comicReaderState.currentPageIndex = 0;
      const select = document.getElementById('comicReaderIssueSelect');
      if (select) select.value = _comicReaderState.currentIssueIndex;
      renderComicReaderCurrentIssue();
      scrollToReaderTop();
    }
  } else {
    // Scroll viewport down
    const vp = document.getElementById('comicReaderViewport');
    if (vp) vp.scrollBy({ top: window.innerHeight * 0.75, behavior: 'smooth' });
  }
}

function prevComicPage() {
  const comic = _comicReaderState.comic;
  if (!comic) return;
  const issue = comic.issues[_comicReaderState.currentIssueIndex];
  if (!issue || !issue.pages) return;

  if (_comicReaderState.readingMode === 'paginated') {
    if (_comicReaderState.currentPageIndex > 0) {
      _comicReaderState.currentPageIndex--;
      renderComicReaderCurrentIssue();
      scrollToReaderTop();
    } else if (_comicReaderState.currentIssueIndex > 0) {
      // Go to previous issue last page
      _comicReaderState.currentIssueIndex--;
      const prevIssue = comic.issues[_comicReaderState.currentIssueIndex];
      _comicReaderState.currentPageIndex = (prevIssue.pages ? prevIssue.pages.length - 1 : 0);
      const select = document.getElementById('comicReaderIssueSelect');
      if (select) select.value = _comicReaderState.currentIssueIndex;
      renderComicReaderCurrentIssue();
      scrollToReaderTop();
    }
  } else {
    // Scroll viewport up
    const vp = document.getElementById('comicReaderViewport');
    if (vp) vp.scrollBy({ top: -window.innerHeight * 0.75, behavior: 'smooth' });
  }
}

function goToComicPage(pageIndex) {
  _comicReaderState.currentPageIndex = pageIndex;
  if (_comicReaderState.readingMode === 'paginated') {
    renderComicReaderCurrentIssue();
    scrollToReaderTop();
  } else {
    const pageEl = document.getElementById(`comicPageItem_${pageIndex}`);
    if (pageEl) {
      pageEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }
}

function scrollToReaderTop() {
  const vp = document.getElementById('comicReaderViewport');
  if (vp) vp.scrollTop = 0;
}

function setupComicReaderKeyboard() {
  if (_comicReaderState.keydownHandler) {
    document.removeEventListener('keydown', _comicReaderState.keydownHandler);
  }

  _comicReaderState.keydownHandler = function(e) {
    const modal = document.getElementById('comicReaderModal');
    if (!modal || !modal.classList.contains('active')) return;

    if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'PageDown') {
      e.preventDefault();
      nextComicPage();
    } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
      e.preventDefault();
      prevComicPage();
    } else if (e.key === 'ArrowDown') {
      const vp = document.getElementById('comicReaderViewport');
      if (vp) vp.scrollBy({ top: 120, behavior: 'smooth' });
    } else if (e.key === 'ArrowUp') {
      const vp = document.getElementById('comicReaderViewport');
      if (vp) vp.scrollBy({ top: -120, behavior: 'smooth' });
    } else if (e.key === 'Escape') {
      closeComicReader();
    } else if (e.key === 'f' || e.key === 'F') {
      toggleComicFullscreen();
    }
  };

  document.addEventListener('keydown', _comicReaderState.keydownHandler);
}


// Auto-initialize lore when DOM is ready
if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => { setTimeout(initLoreTab, 100); });
  } else {
    setTimeout(initLoreTab, 100);
  }
}
