require('dotenv').config();
const express = require('express');
const cors = require('cors');
const { google } = require('googleapis');
const path = require('path');

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const PORT = process.env.PORT || 3000;

// ---------- Google Sheets helpers ----------

let sheetsClient = null;
let currentSheetId = process.env.GOOGLE_SHEET_ID || null;

async function getSheetsClient() {
  if (sheetsClient) return sheetsClient;

  let auth;
  // If we are on a cloud host cleanly injecting the JSON as a secret
  if (process.env.GOOGLE_CREDENTIALS_JSON) {
    let creds;
    try {
      creds = JSON.parse(process.env.GOOGLE_CREDENTIALS_JSON);
    } catch (e) {
      throw new Error('Could not parse GOOGLE_CREDENTIALS_JSON. Make sure it is valid JSON.');
    }
    
    auth = new google.auth.GoogleAuth({
      credentials: {
        client_email: creds.client_email,
        private_key: creds.private_key,
      },
      scopes: ['https://www.googleapis.com/auth/spreadsheets'],
    });
  } else {
    // Fallback for local development via file
    const credPath = process.env.GOOGLE_CREDENTIALS_PATH || './credentials.json';
    auth = new google.auth.GoogleAuth({
      keyFile: path.resolve(credPath),
      scopes: ['https://www.googleapis.com/auth/spreadsheets'],
    });
  }

  const authClient = await auth.getClient();
  sheetsClient = google.sheets({ version: 'v4', auth: authClient });
  return sheetsClient;
}

function getSheetId() {
  if (!currentSheetId) {
    throw new Error('No Google Sheet ID configured. Set GOOGLE_SHEET_ID in .env or provide it via the UI.');
  }
  return currentSheetId;
}

// ---------- API Routes ----------

// Health / status
app.get('/api/status', (_req, res) => {
  res.json({
    connected: !!currentSheetId,
    sheetId: currentSheetId ? `...${currentSheetId.slice(-6)}` : null,
  });
});

// Set / change sheet ID at runtime
app.post('/api/connect', (req, res) => {
  const { sheetId } = req.body;
  if (!sheetId || typeof sheetId !== 'string' || sheetId.trim().length === 0) {
    return res.status(400).json({ error: 'Please provide a valid Google Sheet ID.' });
  }
  currentSheetId = sheetId.trim();
  res.json({ success: true, sheetId: currentSheetId });
});

// List committees (= worksheet tab names)
app.get('/api/committees', async (_req, res) => {
  try {
    const sheets = await getSheetsClient();
    const spreadsheet = await sheets.spreadsheets.get({
      spreadsheetId: getSheetId(),
    });

    const committees = spreadsheet.data.sheets.map((s) => s.properties.title);
    res.json({ committees });
  } catch (err) {
    console.error('GET /api/committees error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// Get all delegates across all committees
app.get('/api/delegates', async (_req, res) => {
  try {
    const sheets = await getSheetsClient();
    const spreadsheet = await sheets.spreadsheets.get({
      spreadsheetId: getSheetId(),
    });

    const tabNames = spreadsheet.data.sheets.map((s) => s.properties.title);
    const ranges = tabNames.map((name) => `'${name}'!A:C`);

    const result = await sheets.spreadsheets.values.batchGet({
      spreadsheetId: getSheetId(),
      ranges,
    });

    const allDelegates = [];
    result.data.valueRanges.forEach((vr, idx) => {
      const committee = tabNames[idx];
      const rows = vr.values || [];
      // Skip header row
      rows.slice(1).forEach((row) => {
        if (row[0]) {
          allDelegates.push({
            name: row[0],
            country: row[1] || '',
            institution: row[2] || '',
            committee,
          });
        }
      });
    });

    res.json({ delegates: allDelegates, committees: tabNames });
  } catch (err) {
    console.error('GET /api/delegates error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// Allocate a delegate
app.post('/api/allocate', async (req, res) => {
  try {
    const { name, country, committee, institution } = req.body;

    // Basic validation
    if (!name || !country || !committee) {
      return res.status(400).json({ error: 'Name, country, and committee are required.' });
    }

    const trimmedName = name.trim();
    const trimmedCountry = country.trim();
    const trimmedCommittee = committee.trim();
    const trimmedInstitution = (institution || '').trim();

    const sheets = await getSheetsClient();
    const sheetId = getSheetId();

    // Fetch all worksheets
    const spreadsheet = await sheets.spreadsheets.get({ spreadsheetId: sheetId });
    const tabNames = spreadsheet.data.sheets.map((s) => s.properties.title);

    // Verify committee exists
    if (!tabNames.includes(trimmedCommittee)) {
      return res.status(400).json({
        error: `Committee "${trimmedCommittee}" does not exist as a worksheet tab.`,
      });
    }

    // Fetch all data across all committees
    const ranges = tabNames.map((t) => `'${t}'!A:C`);
    const batchResult = await sheets.spreadsheets.values.batchGet({
      spreadsheetId: sheetId,
      ranges,
    });

    // CHECK 1: Does this name already exist in ANY committee?
    for (let i = 0; i < batchResult.data.valueRanges.length; i++) {
      const rows = batchResult.data.valueRanges[i].values || [];
      for (let r = 1; r < rows.length; r++) {
        if (rows[r][0] && rows[r][0].trim().toLowerCase() === trimmedName.toLowerCase()) {
          return res.status(409).json({
            error: `Delegate "${trimmedName}" is already allocated in committee "${tabNames[i]}".`,
            type: 'DUPLICATE_NAME',
          });
        }
      }
    }

    // CHECK 2: Does this country + committee combination already exist?
    const comIdx = tabNames.indexOf(trimmedCommittee);
    const comRows = batchResult.data.valueRanges[comIdx].values || [];
    for (let r = 1; r < comRows.length; r++) {
      if (comRows[r][1] && comRows[r][1].trim().toLowerCase() === trimmedCountry.toLowerCase()) {
        return res.status(409).json({
          error: `Country "${trimmedCountry}" is already allocated in committee "${trimmedCommittee}".`,
          type: 'DUPLICATE_COUNTRY_COMMITTEE',
        });
      }
    }

    // All checks passed — append the row
    await sheets.spreadsheets.values.append({
      spreadsheetId: sheetId,
      range: `'${trimmedCommittee}'!A:C`,
      valueInputOption: 'USER_ENTERED',
      requestBody: {
        values: [[trimmedName, trimmedCountry, trimmedInstitution]],
      },
    });

    res.json({
      success: true,
      message: `Successfully allocated "${trimmedName}" as "${trimmedCountry}" in "${trimmedCommittee}".`,
      delegate: {
        name: trimmedName,
        country: trimmedCountry,
        institution: trimmedInstitution,
        committee: trimmedCommittee,
      },
    });
  } catch (err) {
    console.error('POST /api/allocate error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// SPA fallback
app.get('*', (_req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`\n  🏛️  MUN Delegate Allocator running at http://localhost:${PORT}\n`);
  if (currentSheetId) {
    console.log(`  📊  Connected to Sheet: ${currentSheetId}\n`);
  } else {
    console.log(`  ⚠️  No Sheet ID configured. Set GOOGLE_SHEET_ID in .env or connect via the UI.\n`);
  }
});
