const { firefox } = require('playwright');
const { createObjectCsvWriter } = require('csv-writer');
const fs = require('fs');
const path = require('path');

//Configurations
const MAX_RESULTS_PER_CITY = 20;
const PAGE_SIZE = 10;
const RANDOM_DELAY = [3000, 7000];
const HEADLESS = true;
const USER_AGENTS = [
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 13_6_0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Safari/537.36',
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Safari/537.36',
];

//List of cities
const CITY_SET = [
  "Birmingham%2C+AL", "Albany%2C+NY", "Albuquerque%2C+NM",
  "Birmingham%2C+AL", "Albany%2C+NY", "Albuquerque%2C+NM",
  "Ames%2C+IA", "Amherst%2C+MA", "Ann+Arbor%2C+MI", "Arlington%2C+TX", "Athens%2C+GA",
  "Auburn%2C+AL", "Baton+Rouge%2C+LA", "Bloomington%2C+IN",
  "Blacksburg%2C+VA", "Bozeman%2C+MT", "Clemson%2C+SC", "College+Station%2C+TX", "Columbia%2C+MO", "Columbia%2C+SC",
  // "Corvallis, OR", "Hattiesburg, MS", "Hanover, NH", "Eugene, OR", "Lexington, KY", "Lawrence, KS",
  // "East Lansing, MI", "Fort Collins, CO", "Lincoln, NE",
  // "Ithaca, NY", "Gainesville, FL", "Champaign, IL", "El Paso, TX", "Iowa City, IA", "Durham, NH",
  // "Manhattan, KS", "Lubbock, TX", "Morgantown, WV",
  // "Honolulu, HI", "Charlottesville, VA", "Knoxville, TN",
  // "Starkville, MS", "Stillwater, OK", "Pullman, WA", "West Lafayette, IN", "Oxford, MS", "University Park, PA",
  // "Vestal, NY", "Notre Dame, IN", "Santa Barbara, CA", "Reno, NV", "Tucson, AZ",
  // "Newark, NJ",
  // "Syracuse, NY", "New Orleans, LA",
  // "Richmond, VA", "Storrs, CT",
  // "Providence, RI", "Newark, DE",
  // "Louisville, KY", "Riverside, CA", "Davis, CA",
  // "Milwaukee, WI", "Orlando, FL",
  // "Cincinnati, OH", "Stony Brook, NY",
  // "Cleveland, OH", "Coral Gables, FL", "Salt Lake City, UT",
  // "Saint Louis, MO", "Denton, TX", "Pittsburgh, PA", "Miami, FL",
  // "Troy, NY", "Norman, OK", "Rochester, NY", "New Haven, CT", "Buffalo, NY",
  // "Santa Cruz, CA", "Madison, WI", "Las Vegas, NV", "Fayetteville, AR",
  // "Columbus, OH", "Chapel Hill, NC", "Nashville, TN", "Tampa, FL",
  // "Detroit, MI", "San Diego, CA", "Houston, TX", "Princeton, NJ",
  // "Irvine, CA", "Raleigh, NC", "Durham, NC", "Boulder, CO", "Tempe, AZ",
  // "Minneapolis, MN", "New Brunswick, NJ", "Austin, TX", "Denver, CO",
  // "Baltimore, MD",
  // "Philadelphia, PA", "Atlanta, GA", "Pasadena, CA", "Los Angeles, CA",
  // "Richardson, TX", "Stanford, CA", "Medford, MA", "Seattle, WA",
  // "Boston, MA", "Cambridge, MA", "Chestnut Hill, MA", "Waltham, MA",
  // "Berkeley, CA", "Chicago, IL", "Evanston, IL",
  // "Fairfax, VA", "College Park, MD", "Washington, DC",
  "New York, NY", "Newark, NJ"
];

//Output folder
const OUT_DIR = path.join(__dirname, 'indeed_output');
if (!fs.existsSync(OUT_DIR)) fs.mkdirSync(OUT_DIR);

async function randomSleep() {
  const [min, max] = RANDOM_DELAY;
  const delay = Math.floor(Math.random() * (max - min + 1)) + min;
  await new Promise(r => setTimeout(r, delay));
}

function pickUA() {
  return USER_AGENTS[Math.floor(Math.random() * USER_AGENTS.length)];
}

async function scrapeCity(browser, city) {
  const context = await browser.newContext({
    userAgent: pickUA(),
    viewport: { width: 1280, height: 800 },
    javaScriptEnabled: true,
    ignoreHTTPSErrors: true,
  });

  const page = await context.newPage();

  const jobs = [];
  let collected = 0;

  for (let start = 0; collected < MAX_RESULTS_PER_CITY; start += PAGE_SIZE) {
    const url = `https://www.indeed.com/jobs?q=business+analytics&l=${city}&radius=25&start=${start}`;
    console.log(`[${city}] fetching start=${start}  →  ${url}`);

    await page.goto(url, { waitUntil: 'networkidle', timeout: 60000 });

    //Wait for jobCards
    await page.waitForSelector('.job_seen_beacon', { timeout: 15000 }).catch(() => {
      console.log('No job cards on this page – probably end of results.');
    });

    const pageJobs = await page.$$eval('.job_seen_beacon', cards => {
      return cards.map(card => {


        const titleEl = card.querySelector('h2.jobTitle a');
        const title = titleEl?.innerText?.trim() || null;

        // get job key (jk) or build link from href
        const jk = titleEl?.getAttribute('data-jk');
        const href = titleEl?.getAttribute('href');
        const link = jk
          ? `https://www.indeed.com/viewjob?jk=${jk}`
          : href
            ? `https://www.indeed.com${href}`
            : null;

        //Get Company
        const company = card.querySelector('[data-testid="company-name"]')?.innerText?.trim() || null;

        //Location
        const location = card.querySelector('[data-testid="text-location"]')?.innerText?.trim() || null;

        //JobType
        const jobType = card.querySelector('[data-testid="attribute_snippet_testid"]')?.innerText?.trim() || null;

        //Salary
        let salaryCard = card.querySelector('div:nth-child(2) > div:nth-child(2)');

        let salary = null;

        if (salaryCard) {
          salary = salaryCard.querySelector('div > span')?.innerText?.trim() || null;
          if (salary && salary.toLowerCase().includes('not provided')) salary = 'not provided';
        }

        return { title, link, company, location, jobType, salary };
      });
    });


    if (pageJobs.length === 0) {
      console.log('No more jobs – stopping pagination.');
      break;
    }

    for (const j of pageJobs) {
      jobs.push({
        city: decodeURIComponent(city.replace(/\+/g, ' ')),
        job_title: j.title || '',
        job_link: j.link || '',
        company_name: j.company || '',
        location: j.location || '',
        summary: (j.summary || '').replace(/[\r\n\t]+/g, ' '),
        salary: j.salary,
      });
      collected++;
      if (collected >= MAX_RESULTS_PER_CITY) break;
    }

    console.log(`Collected ${collected} jobs for ${city}`);

    await randomSleep();
  }

  await context.close();
  return jobs;
}

(async () => {
  const browser = await firefox.launch({ headless: HEADLESS });

  for (const city of CITY_SET) {
    console.log(`\n=== STARTING CITY: ${city} ===`);
    const data = await scrapeCity(browser, city);

    // ---- write CSV ----
    const safeCity = city.replace(/[^a-zA-Z0-9]/g, '_');
    const csvPath = path.join(OUT_DIR, `business_analytics_${safeCity}_${MAX_RESULTS_PER_CITY}.csv`);
    const csvWriter = createObjectCsvWriter({
      path: csvPath,
      header: [
        { id: 'city', title: 'city' },
        { id: 'job_title', title: 'job_title' },
        { id: 'job_link', title: 'job_link' },
        { id: 'company_name', title: 'company_name' },
        { id: 'location', title: 'location' },
        { id: 'summary', title: 'summary' },
        { id: 'salary', title: 'salary' },
      ],
    });

    await csvWriter.writeRecords(data);
    console.log(`Saved ${data.length} rows → ${csvPath}`);
  }

  await browser.close();
  console.log('\nAll done!');
})();