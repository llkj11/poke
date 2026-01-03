/**
 * Pokémon Matchup Tool
 * Compact, single-screen type matchup calculator
 */

const CONFIG = {
    API_BASE: 'https://pokeapi.co/api/v2',
    SPRITE_BASE: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon',
    ARTWORK_BASE: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork',
    CACHE_KEY: 'poke-type-cache-v3',
    ALL_DEX_KEY: 'poke-all-dex-cache'
};

const ALL_TYPES = [
    'normal', 'fire', 'water', 'electric', 'grass', 'ice',
    'fighting', 'poison', 'ground', 'flying', 'psychic', 'bug',
    'rock', 'ghost', 'dragon', 'dark', 'steel', 'fairy'
];

// State
const state = {
    mode: 'za', // 'za' or 'all'
    zaDex: [],
    allDex: [],
    allDexLoaded: false,
    typeCache: {},
    pokemonCache: new Map(),
    myPokemon: null,
    enemyPokemon: null
};

// DOM
const dom = {};

// Init
document.addEventListener('DOMContentLoaded', init);

async function init() {
    // Cache DOM
    dom.mySearch = document.getElementById('my-search');
    dom.enemySearch = document.getElementById('enemy-search');
    dom.myDropdown = document.getElementById('my-dropdown');
    dom.enemyDropdown = document.getElementById('enemy-dropdown');
    dom.myDisplay = document.getElementById('my-display');
    dom.enemyDisplay = document.getElementById('enemy-display');
    dom.matchupResult = document.getElementById('matchup-result');
    dom.myLevel = document.getElementById('my-level');
    dom.enemyLevel = document.getElementById('enemy-level');
    dom.myAlpha = document.getElementById('my-alpha');
    dom.enemyAlpha = document.getElementById('enemy-alpha');
    dom.modeZa = document.getElementById('mode-za');
    dom.modeAll = document.getElementById('mode-all');

    // Load data
    await loadZaDex();
    await loadTypeCache();

    // Event listeners
    setupListeners();
    setupModeToggle();
}

async function loadZaDex() {
    try {
        const res = await fetch('./data/za_dex.json');
        state.zaDex = await res.json();
    } catch (e) {
        console.error('Failed to load dex:', e);
    }
}

async function loadAllDex() {
    if (state.allDexLoaded) return;

    // Check localStorage cache first
    const cached = localStorage.getItem(CONFIG.ALL_DEX_KEY);
    if (cached) {
        try {
            state.allDex = JSON.parse(cached);
            if (state.allDex.length > 0) {
                state.allDexLoaded = true;
                return;
            }
        } catch (e) { }
    }

    try {
        // Fetch all Pokemon (limit to first 1025 to cover all current Pokemon)
        const res = await fetch(`${CONFIG.API_BASE}/pokemon?limit=1025`);
        const data = await res.json();

        state.allDex = data.results.map((p, index) => {
            // Extract ID from URL
            const urlParts = p.url.split('/');
            const id = parseInt(urlParts[urlParts.length - 2]);
            return {
                name: p.name,
                display: capitalize(p.name.replace(/-/g, ' ')),
                id: id
            };
        });

        state.allDexLoaded = true;
        localStorage.setItem(CONFIG.ALL_DEX_KEY, JSON.stringify(state.allDex));
    } catch (e) {
        console.error('Failed to load all Pokemon:', e);
    }
}

function setupModeToggle() {
    dom.modeZa.addEventListener('click', () => setMode('za'));
    dom.modeAll.addEventListener('click', async () => {
        dom.modeAll.textContent = 'Loading...';
        await loadAllDex();
        dom.modeAll.textContent = 'All';
        setMode('all');
    });
}

function setMode(mode) {
    state.mode = mode;

    // Update button states
    dom.modeZa.classList.toggle('active', mode === 'za');
    dom.modeAll.classList.toggle('active', mode === 'all');

    // Clear search inputs
    dom.mySearch.value = '';
    dom.enemySearch.value = '';
    dom.myDropdown.classList.remove('active');
    dom.enemyDropdown.classList.remove('active');
}

function getCurrentDex() {
    return state.mode === 'za' ? state.zaDex : state.allDex;
}

async function loadTypeCache() {
    const cached = localStorage.getItem(CONFIG.CACHE_KEY);
    if (cached) {
        try {
            state.typeCache = JSON.parse(cached);
            if (Object.keys(state.typeCache).length === 18) return;
        } catch (e) { }
    }

    // Fetch all types
    await Promise.all(ALL_TYPES.map(async type => {
        const res = await fetch(`${CONFIG.API_BASE}/type/${type}`);
        const data = await res.json();
        state.typeCache[type] = {
            weakTo: data.damage_relations.double_damage_from.map(t => t.name),
            resistsFrom: data.damage_relations.half_damage_from.map(t => t.name),
            immuneFrom: data.damage_relations.no_damage_from.map(t => t.name)
        };
    }));

    localStorage.setItem(CONFIG.CACHE_KEY, JSON.stringify(state.typeCache));
}

async function fetchPokemon(name) {
    if (state.pokemonCache.has(name)) return state.pokemonCache.get(name);

    try {
        const res = await fetch(`${CONFIG.API_BASE}/pokemon/${name}`);
        const data = await res.json();

        const pokemon = {
            name: data.name,
            id: data.id,
            types: data.types.map(t => t.type.name),
            artwork: `${CONFIG.ARTWORK_BASE}/${data.id}.png`
        };

        state.pokemonCache.set(name, pokemon);
        return pokemon;
    } catch (e) {
        console.error('Fetch failed:', e);
        return null;
    }
}

// Type Math
function getWeaknesses(types) {
    const mults = {};
    ALL_TYPES.forEach(t => mults[t] = 1);

    types.forEach(defType => {
        const rel = state.typeCache[defType];
        if (!rel) return;
        rel.weakTo.forEach(t => mults[t] *= 2);
        rel.resistsFrom.forEach(t => mults[t] *= 0.5);
        rel.immuneFrom.forEach(t => mults[t] = 0);
    });

    return {
        quad: Object.entries(mults).filter(([, m]) => m >= 4).map(([t]) => t),
        double: Object.entries(mults).filter(([, m]) => m === 2).map(([t]) => t),
        immune: Object.entries(mults).filter(([, m]) => m === 0).map(([t]) => t)
    };
}

function getMatchupMultiplier(attackType, defenderTypes) {
    let mult = 1;
    defenderTypes.forEach(defType => {
        const rel = state.typeCache[defType];
        if (!rel) return;
        if (rel.weakTo.includes(attackType)) mult *= 2;
        else if (rel.resistsFrom.includes(attackType)) mult *= 0.5;
        else if (rel.immuneFrom.includes(attackType)) mult = 0;
    });
    return mult;
}

// Event Listeners
function setupListeners() {
    // My search
    dom.mySearch.addEventListener('input', () => showDropdown('my'));
    dom.mySearch.addEventListener('focus', () => showDropdown('my'));
    dom.mySearch.addEventListener('keydown', e => {
        if (e.key === 'Enter') selectTopResult('my');
    });

    // Enemy search
    dom.enemySearch.addEventListener('input', () => showDropdown('enemy'));
    dom.enemySearch.addEventListener('focus', () => showDropdown('enemy'));
    dom.enemySearch.addEventListener('keydown', e => {
        if (e.key === 'Enter') selectTopResult('enemy');
    });

    // Close dropdowns on outside click
    document.addEventListener('click', e => {
        if (!e.target.closest('.search-wrapper')) {
            dom.myDropdown.classList.remove('active');
            dom.enemyDropdown.classList.remove('active');
        }
    });

    // Level and Alpha changes trigger matchup update
    dom.myLevel.addEventListener('input', () => updateMatchup());
    dom.enemyLevel.addEventListener('input', () => updateMatchup());
    dom.myAlpha.addEventListener('change', () => updateMatchup());
    dom.enemyAlpha.addEventListener('change', () => updateMatchup());
}

function showDropdown(pane) {
    const search = pane === 'my' ? dom.mySearch : dom.enemySearch;
    const dropdown = pane === 'my' ? dom.myDropdown : dom.enemyDropdown;
    const query = search.value.toLowerCase().trim();
    const dex = getCurrentDex();

    const filtered = dex.filter(p =>
        p.display.toLowerCase().includes(query) || p.name.includes(query)
    ).slice(0, 10);

    if (filtered.length === 0) {
        dropdown.classList.remove('active');
        return;
    }

    dropdown.innerHTML = filtered.map(p => `
        <div class="dropdown-item" data-name="${p.name}" data-pane="${pane}">
            <img src="${CONFIG.SPRITE_BASE}/${p.id}.png" alt="" onerror="this.style.display='none'">
            <span class="dropdown-item-name">${p.display}</span>
        </div>
    `).join('');

    dropdown.querySelectorAll('.dropdown-item').forEach(item => {
        item.addEventListener('click', () => selectPokemon(item.dataset.name, item.dataset.pane));
    });

    dropdown.classList.add('active');
}

async function selectTopResult(pane) {
    const search = pane === 'my' ? dom.mySearch : dom.enemySearch;
    const dropdown = pane === 'my' ? dom.myDropdown : dom.enemyDropdown;
    const query = search.value.toLowerCase().trim();
    const dex = getCurrentDex();

    const match = dex.find(p =>
        p.display.toLowerCase().includes(query) || p.name.includes(query)
    );

    if (match) {
        await selectPokemon(match.name, pane);
        dropdown.classList.remove('active');
        search.blur();
    }
}

async function selectPokemon(name, pane) {
    const display = pane === 'my' ? dom.myDisplay : dom.enemyDisplay;
    const search = pane === 'my' ? dom.mySearch : dom.enemySearch;
    const dropdown = pane === 'my' ? dom.myDropdown : dom.enemyDropdown;

    display.innerHTML = '<div class="empty-state">Loading...</div>';

    const pokemon = await fetchPokemon(name);
    if (!pokemon) {
        display.innerHTML = '<div class="empty-state">Failed to load</div>';
        return;
    }

    if (pane === 'my') state.myPokemon = pokemon;
    else state.enemyPokemon = pokemon;

    search.value = '';
    dropdown.classList.remove('active');

    renderPokemon(pokemon, display, pane);
    updateMatchup();
}

function renderPokemon(pokemon, container, pane) {
    const weaknesses = getWeaknesses(pokemon.types);
    const weakList = [...weaknesses.quad.map(t => ({ t, m: '4×' })), ...weaknesses.double.map(t => ({ t, m: '2×' }))];

    container.innerHTML = `
        <div class="pokemon-card">
            <img class="pokemon-sprite" src="${pokemon.artwork}" alt="${pokemon.name}">
            <div class="pokemon-name">${capitalize(pokemon.name)}</div>
            <div class="pokemon-types">
                ${pokemon.types.map(t => `<span class="type-badge type-badge--${t}">${t}</span>`).join('')}
            </div>
            ${weakList.length ? `
                <div class="weakness-info">
                    <div class="weakness-label">Weak to:</div>
                    <div class="weakness-types">
                        ${weakList.map(w => `<span class="type-badge type-badge--${w.t}">${w.t} ${w.m}</span>`).join('')}
                    </div>
                </div>
            ` : ''}
            ${weaknesses.immune.length ? `
                <div class="weakness-info">
                    <div class="weakness-label" style="color: var(--accent-advantage);">Immune to:</div>
                    <div class="weakness-types">
                        ${weaknesses.immune.map(t => `<span class="type-badge type-badge--${t}">${t}</span>`).join('')}
                    </div>
                </div>
            ` : ''}
        </div>
    `;
}

function updateMatchup() {
    const my = state.myPokemon;
    const enemy = state.enemyPokemon;

    if (!my || !enemy) {
        dom.matchupResult.innerHTML = '';
        return;
    }

    // Get level/alpha values
    const myLevel = parseInt(dom.myLevel.value) || null;
    const enemyLevel = parseInt(dom.enemyLevel.value) || null;
    const myAlpha = dom.myAlpha.checked;
    const enemyAlpha = dom.enemyAlpha.checked;

    // Calculate best STAB from each side
    let myBestMult = 0;
    let myBestType = '';
    my.types.forEach(t => {
        const mult = getMatchupMultiplier(t, enemy.types);
        if (mult > myBestMult) {
            myBestMult = mult;
            myBestType = t;
        }
    });

    let enemyBestMult = 0;
    let enemyBestType = '';
    enemy.types.forEach(t => {
        const mult = getMatchupMultiplier(t, my.types);
        if (mult > enemyBestMult) {
            enemyBestMult = mult;
            enemyBestType = t;
        }
    });

    // Calculate level-based advantage
    let levelAdvantage = null; // null = not applicable, 'my', 'enemy', 'even'
    let levelWarning = '';

    if (myLevel && enemyLevel) {
        // Alpha gives ~1.5x stat boost, roughly equivalent to +10-15 levels
        const myEffective = myLevel + (myAlpha ? 12 : 0);
        const enemyEffective = enemyLevel + (enemyAlpha ? 12 : 0);
        const levelDiff = myEffective - enemyEffective;

        if (levelDiff >= 10) {
            levelAdvantage = 'my';
        } else if (levelDiff <= -10) {
            levelAdvantage = 'enemy';
        } else if (Math.abs(levelDiff) <= 3) {
            levelAdvantage = 'even';
        } else {
            levelAdvantage = levelDiff > 0 ? 'my-slight' : 'enemy-slight';
        }
    } else if (myAlpha && !enemyAlpha) {
        levelWarning = 'Your Alpha has boosted stats';
    } else if (enemyAlpha && !myAlpha) {
        levelWarning = '⚠️ Enemy Alpha has boosted stats!';
    }

    // Determine verdict
    let verdict = '';
    let verdictClass = '';
    let reason = '';

    // Level can override type matchup
    if (levelAdvantage === 'enemy' && myBestMult <= enemyBestMult) {
        verdict = '✗ OUTLEVELED';
        verdictClass = 'verdict--disadvantage';
        reason = `Enemy is much stronger (Lv${enemyLevel}${enemyAlpha ? ' α' : ''} vs Lv${myLevel}${myAlpha ? ' α' : ''})`;
    } else if (levelAdvantage === 'my' && myBestMult >= enemyBestMult) {
        verdict = '✓ DOMINATING';
        verdictClass = 'verdict--advantage';
        reason = `You outlevel them (Lv${myLevel}${myAlpha ? ' α' : ''} vs Lv${enemyLevel}${enemyAlpha ? ' α' : ''})`;
    } else if (myBestMult > enemyBestMult) {
        verdict = '✓ ADVANTAGE';
        verdictClass = 'verdict--advantage';
        reason = `Your ${capitalize(myBestType)} hits ${formatMult(myBestMult)}`;
        if (enemyBestMult > 1) {
            reason += `, but watch for ${capitalize(enemyBestType)} ${formatMult(enemyBestMult)}`;
        }
        if (levelAdvantage === 'enemy-slight') {
            reason += '. They have slight level edge';
        }
    } else if (enemyBestMult > myBestMult) {
        verdict = '✗ DISADVANTAGE';
        verdictClass = 'verdict--disadvantage';
        reason = `Enemy ${capitalize(enemyBestType)} hits you ${formatMult(enemyBestMult)}`;
        if (myBestMult > 1) {
            reason += `, but you can hit ${formatMult(myBestMult)} with ${capitalize(myBestType)}`;
        }
        if (levelAdvantage === 'my-slight') {
            reason += '. Your level edge helps';
        }
    } else {
        verdict = '– EVEN';
        verdictClass = 'verdict--neutral';
        if (myBestMult > 1) {
            reason = `Both hit ${formatMult(myBestMult)}`;
        } else {
            reason = 'No super-effective STAB';
        }
        if (levelAdvantage === 'my-slight' || levelAdvantage === 'my') {
            reason += '. Your level advantage tips it';
            verdict = '✓ SLIGHT EDGE';
            verdictClass = 'verdict--advantage';
        } else if (levelAdvantage === 'enemy-slight' || levelAdvantage === 'enemy') {
            reason += '. Their level tips it';
            verdict = '✗ SLIGHT DISADVANTAGE';
            verdictClass = 'verdict--disadvantage';
        }
    }

    // Add level warning if applicable
    if (levelWarning && !levelAdvantage) {
        reason += (reason ? '. ' : '') + levelWarning;
    }

    dom.matchupResult.innerHTML = `
        <div class="verdict ${verdictClass}">${verdict}</div>
        <div class="matchup-reason">${reason}</div>
        <div class="matchup-detail">
            <span class="type-badge type-badge--${myBestType}" style="font-size:0.55rem;padding:2px 5px;">${myBestType}</span>
            <span class="mult ${getMultClass(myBestMult)}">${formatMult(myBestMult)}</span>
            <span style="color:var(--text-muted);font-size:0.7rem;">vs</span>
            <span class="mult ${getMultClass(enemyBestMult)}">${formatMult(enemyBestMult)}</span>
            <span class="type-badge type-badge--${enemyBestType}" style="font-size:0.55rem;padding:2px 5px;">${enemyBestType}</span>
        </div>
    `;
}

// Utilities
function capitalize(s) {
    return s.charAt(0).toUpperCase() + s.slice(1);
}

function formatMult(m) {
    if (m === 0) return '0×';
    if (m === 0.25) return '¼×';
    if (m === 0.5) return '½×';
    if (m === 1) return '1×';
    if (m === 2) return '2×';
    if (m >= 4) return '4×';
    return `${m}×`;
}

function getMultClass(m) {
    if (m >= 4) return 'mult--4x';
    if (m === 2) return 'mult--2x';
    if (m === 1) return 'mult--1x';
    if (m === 0.5) return 'mult--half';
    if (m === 0.25) return 'mult--quarter';
    if (m === 0) return 'mult--0x';
    return '';
}
