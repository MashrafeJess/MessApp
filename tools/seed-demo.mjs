/**
 * Fills a freshly migrated MessApp database with believable demo data, so the
 * app has something to show. Safe to re-run: anything that already exists is
 * skipped rather than duplicated.
 *
 *   node tools/seed-demo.mjs
 *
 * Environment overrides:
 *   API_URL          default http://localhost:5008
 *   MANAGER_PHONE    default 01700000000
 *   MANAGER_PASSWORD default Manager123
 */

const API = (process.env.API_URL ?? 'http://localhost:5008').replace(/\/$/, '');
const MANAGER_PHONE = process.env.MANAGER_PHONE ?? '01700000000';
const MANAGER_PASSWORD = process.env.MANAGER_PASSWORD ?? 'Manager123';
// The API seeds its first manager as "Mess Manager"; give them a real name so the
// demo reads like a real mess.
const MANAGER_NAME = process.env.MANAGER_NAME ?? 'Mashrafe';

/* Deterministic pseudo-randomness, so every run produces the same mess. */
let seed = 20261216;
const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
const pick = (list) => list[Math.floor(rnd() * list.length)];

const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

async function call(path, { method = 'GET', body, token } = {}) {
  const response = await fetch(`${API}${path}`, {
    method,
    headers: {
      Accept: 'application/json',
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const text = await response.text();
  const data = text ? JSON.parse(text) : null;
  if (!response.ok) {
    const message = data?.message
      ?? (data?.errors ? Object.values(data.errors).flat().join('; ') : null)
      ?? `${response.status} ${response.statusText}`;
    const error = new Error(`${method} ${path} -> ${message}`);
    error.status = response.status;
    throw error;
  }
  return data;
}

const MEMBERS = [
  { name: 'Piyash', phone: '01722222222', password: 'Piyash123', login: true },
  { name: 'Jewel', phone: '01711111111', password: 'Jewel1234', login: true },
  { name: 'Rakib', phone: '01733333333' },
  { name: 'Tanvir', phone: '01744444444' },
  { name: 'Sumon', phone: '01755555555' },
];

// Deposits are deliberately uneven: some housemates end up owing, some get money
// back, which is the whole point of the balance screen.
const DEPOSITS = { Mashrafe: 7000, Piyash: 4000, Jewel: 6500, Rakib: 7500, Tanvir: 3500, Sumon: 6000 };

const BAZAR_NOTES = [
  'rice, lentils, oil', 'fish and vegetables', 'chicken, spices', 'beef for Friday',
  'eggs, milk, bread', 'vegetables and fruit', 'rice and onions', 'fish, potato, chili',
];

async function main() {
  process.stdout.write(`Seeding demo data into ${API}\n\n`);

  /* ---------------------------------------------------------- sign in -- */
  const auth = await call('/api/auth/login', {
    method: 'POST',
    body: { phone: MANAGER_PHONE, password: MANAGER_PASSWORD },
  });
  const token = auth.token;
  console.log(`signed in as ${auth.name} (${auth.role})`);

  /* --------------------------------------------------------- members -- */
  let existing = await call('/api/members', { token });
  const seeded = existing.find((m) => m.name === 'Mess Manager');
  if (seeded) {
    await call(`/api/members/${seeded.id}`, {
      method: 'PUT', token,
      body: { name: MANAGER_NAME, phone: seeded.phone, sortOrder: 0 },
    });
    console.log(`manager renamed to ${MANAGER_NAME}`);
    existing = await call('/api/members', { token });
  }
  const byName = new Map(existing.map((m) => [m.name.toLowerCase(), m]));

  for (const [index, person] of MEMBERS.entries()) {
    if (byName.has(person.name.toLowerCase())) {
      console.log(`member ${person.name} already there`);
      continue;
    }
    if (person.login) {
      await call('/api/auth/register', {
        method: 'POST', token,
        body: { phone: person.phone, password: person.password, memberName: person.name, isManager: false },
      });
      console.log(`member ${person.name} created with a login (${person.phone} / ${person.password})`);
    } else {
      await call('/api/members', {
        method: 'POST', token,
        body: { name: person.name, phone: person.phone, joinDate: null, sortOrder: index + 1 },
      });
      console.log(`member ${person.name} created`);
    }
  }

  existing = await call('/api/members', { token });
  const members = existing.filter((m) => m.isActive);
  const memberByName = new Map(members.map((m) => [m.name.toLowerCase(), m]));
  // The seeded manager account is a member too, but leave it out of the meal sheet
  // so the demo reads like five housemates.
  // The manager lives in the mess too, so they eat and pay like everyone else.
  const eaters = members;

  /* ----------------------------------------------------------- month -- */
  const today = new Date();
  const year = today.getFullYear();
  const monthNumber = today.getMonth() + 1;

  const months = await call('/api/months', { token });
  let month = months.find((m) => m.year === year && m.month === monthNumber);
  if (!month) {
    month = await call('/api/months', { method: 'POST', token, body: { year, month: monthNumber } });
    console.log(`month ${year}-${pad(monthNumber)} created`);
  } else {
    console.log(`month ${year}-${pad(monthNumber)} already there`);
  }
  if (month.isClosed) {
    console.log('\nThat month is already closed — nothing more to seed.');
    return;
  }

  /* ----------------------------------------------------------- meals -- */
  const days = [];
  for (let d = 1; d <= today.getDate(); d++) days.push(`${year}-${pad(monthNumber)}-${pad(d)}`);

  const alreadyMeals = await call(`/api/meals?monthId=${month.id}`, { token });
  const mealKeys = new Set(alreadyMeals.map((m) => `${m.memberId}:${m.date}`));

  let mealsAdded = 0;
  for (const date of days) {
    for (const member of eaters) {
      if (mealKeys.has(`${member.id}:${date}`)) continue;
      // Most people eat twice a day; now and then someone is out.
      const count = pick([2, 2, 2, 2, 1.5, 1, 2, 0, 2, 1]);
      await call('/api/meals', {
        method: 'POST', token,
        body: { messMonthId: month.id, memberId: member.id, date, count },
      });
      mealsAdded++;
    }
  }
  console.log(`${mealsAdded} meal entries added across ${days.length} days`);

  /* ----------------------------------------------------------- bazar -- */
  const existingBazars = await call(`/api/bazars?monthId=${month.id}`, { token });
  if (existingBazars.length === 0) {
    const bazarDays = days.filter((_, i) => i % 2 === 0).slice(0, 8);
    for (const [i, date] of bazarDays.entries()) {
      const buyer = eaters[i % eaters.length];
      await call('/api/bazars', {
        method: 'POST', token,
        body: {
          messMonthId: month.id,
          date,
          amount: Math.round((900 + rnd() * 1700) / 10) * 10,
          boughtByMemberId: buyer.id,
          note: BAZAR_NOTES[i % BAZAR_NOTES.length],
        },
      });
    }
    console.log(`${bazarDays.length} bazar entries added`);
  } else {
    console.log(`${existingBazars.length} bazar entries already there`);
  }

  /* -------------------------------------------------------- deposits -- */
  const existingDeposits = await call(`/api/deposits?monthId=${month.id}`, { token });
  if (existingDeposits.length === 0) {
    for (const [i, member] of eaters.entries()) {
      await call('/api/deposits', {
        method: 'POST', token,
        body: {
          messMonthId: month.id,
          memberId: member.id,
          amount: DEPOSITS[member.name] ?? 5000,
          date: days[Math.min(1, days.length - 1)],
          note: i % 2 === 0 ? 'bkash' : 'cash',
        },
      });
    }
    console.log(`${eaters.length} deposits added`);
  } else {
    console.log(`${existingDeposits.length} deposits already there`);
  }

  /* ---------------------------------------------------- shared costs -- */
  const existingCosts = await call(`/api/extra-costs?monthId=${month.id}`, { token });
  if (existingCosts.length === 0) {
    const costs = [
      { type: 2, splitType: 2, amount: 12000, note: 'House rent' },     // Equal
      { type: 3, splitType: 2, amount: 1200, note: 'Wifi' },            // Equal
      { type: 4, splitType: 2, amount: 1100, note: 'Gas cylinder' },    // Equal
      { type: 1, splitType: 1, amount: 500, note: 'Khala, per head' },  // FixedPerMember
    ];
    for (const cost of costs) {
      await call('/api/extra-costs', { method: 'POST', token, body: { messMonthId: month.id, ...cost } });
    }
    console.log(`${costs.length} shared costs added`);
  } else {
    console.log(`${existingCosts.length} shared costs already there`);
  }

  /* --------------------------------------------------- meal requests -- */
  const pending = await call(`/api/meal-requests?monthId=${month.id}&status=1`, { token });
  if (pending.length === 0) {
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);
    const requestDate = tomorrow.getMonth() + 1 === monthNumber ? iso(tomorrow) : iso(today);

    for (const person of MEMBERS.filter((p) => p.login)) {
      const member = memberByName.get(person.name.toLowerCase());
      if (!member) continue;
      try {
        const memberAuth = await call('/api/auth/login', {
          method: 'POST', body: { phone: person.phone, password: person.password },
        });
        await call('/api/meal-requests', {
          method: 'POST', token: memberAuth.token,
          body: {
            messMonthId: month.id,
            date: requestDate,
            count: person.name === 'Piyash' ? 0 : 1,
            note: person.name === 'Piyash' ? 'Going home for the night' : 'Only lunch tomorrow',
          },
        });
        console.log(`pending meal request from ${person.name} for ${requestDate}`);
      } catch (e) {
        console.log(`could not add a request for ${person.name}: ${e.message}`);
      }
    }
  } else {
    console.log(`${pending.length} pending requests already there`);
  }

  /* --------------------------------------------------------- summary -- */
  const summary = await call(`/api/months/${month.id}/summary`, { token });
  console.log('\n--- month so far -------------------------------');
  console.log(`total bazar   ${summary.totalBazar.toFixed(2)}`);
  console.log(`total meals   ${summary.totalMeals}`);
  console.log(`meal rate     ${summary.mealRate.toFixed(2)}`);
  for (const row of summary.members) {
    console.log(
      `  ${row.memberName.padEnd(14)} meals ${String(row.totalMeals).padStart(5)}` +
      `  deposit ${row.totalDeposit.toFixed(0).padStart(6)}` +
      `  balance ${row.finalBalance.toFixed(2).padStart(10)}`,
    );
  }

  console.log('\nSign in with:');
  console.log(`  manager  ${MANAGER_PHONE} / ${MANAGER_PASSWORD}`);
  for (const p of MEMBERS.filter((m) => m.login)) {
    console.log(`  member   ${p.phone} / ${p.password}  (${p.name})`);
  }
}

main().catch((e) => {
  console.error(`\nSeeding failed: ${e.message}`);
  if (e.status === 0 || e.code === 'ECONNREFUSED') {
    console.error(`Is the API running at ${API}?`);
  }
  process.exit(1);
});
