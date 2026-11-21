// Generates demo/LSAWS-demo-data.xlsx: a fictional college with fictional students, companies and drives.
// Every name, number and email here is made up. Run: node scripts/make-demo-data.mjs
import * as XLSX from 'xlsx';
import { mkdirSync } from 'node:fs';

let seed = 20261121;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const pick = (a) => a[Math.floor(rnd() * a.length)];
const num = (a, b, d = 1) => Math.round((a + rnd() * (b - a)) * 10 ** d) / 10 ** d;

const FIRST_M = ['Arjun', 'Rahul', 'Karthik', 'Vikram', 'Rohan', 'Aditya', 'Siddharth', 'Nikhil', 'Pranav', 'Varun', 'Harish', 'Manoj', 'Suresh', 'Imran', 'Joseph', 'Anil', 'Deepak', 'Gautam', 'Kiran', 'Tarun'];
const FIRST_F = ['Ananya', 'Priya', 'Divya', 'Sneha', 'Kavya', 'Meera', 'Lakshmi', 'Pooja', 'Shreya', 'Nandini', 'Aisha', 'Fathima', 'Riya', 'Swathi', 'Harini', 'Bhavana', 'Keerthi', 'Neha', 'Sana', 'Varsha'];
const LAST = ['Rao', 'Sharma', 'Iyer', 'Reddy', 'Nair', 'Kumar', 'Gowda', 'Menon', 'Patil', 'Das', 'Singh', 'Joshi', 'Pillai', 'Hegde', 'Shetty', 'Naidu', 'Khan', 'Thomas', 'Bhat', 'Varma'];
const CITIES = [['Bengaluru', 'Karnataka'], ['Mysuru', 'Karnataka'], ['Chennai', 'Tamil Nadu'], ['Coimbatore', 'Tamil Nadu'], ['Hyderabad', 'Telangana'], ['Kochi', 'Kerala'], ['Pune', 'Maharashtra'], ['Patna', 'Bihar'], ['Kolkata', 'West Bengal'], ['Vijayawada', 'Andhra Pradesh']];
const SPECS = ['Marketing', 'Finance', 'Human Resources', 'Business Analytics', 'SCM / Operations'];
const UG = ['B.Com', 'BBA', 'BCA', 'B.Sc', 'B.E.', 'BA'];

const students = [];
for (let i = 1; i <= 120; i++) {
  const g = rnd() < 0.5 ? 'Male' : 'Female';
  const fn = pick(g === 'Male' ? FIRST_M : FIRST_F), ln = pick(LAST);
  const course = i <= 90 ? 'MBA' : 'PGDM';
  const s1 = pick(SPECS); let s2 = pick(SPECS); if (s2 === s1) s2 = SPECS[(SPECS.indexOf(s1) + 1) % SPECS.length];
  const [city, state] = pick(CITIES);
  students.push({
    'University register number': `DEMO25${course === 'MBA' ? 'MBA' : 'PGD'}${String(i).padStart(3, '0')}`,
    'First name': fn, 'Last name': ln, Programme: course, 'Department / section': course, Batch: '2025-27',
    'Specialisation 1 (major)': s1, 'Specialisation 2 (minor)': s2, Gender: g,
    'Date of birth': `200${Math.floor(num(1, 4, 0))}-${String(Math.floor(num(1, 12, 0))).padStart(2, '0')}-${String(Math.floor(num(1, 28, 0))).padStart(2, '0')}`,
    'Email (login)': `${fn}.${ln}${i}@example.com`.toLowerCase(), 'Mobile number': `9${String(100000000 + i * 7919).slice(0, 9)}`,
    'Home city / town': city, 'Home state': state, 'Languages known': pick(['English, Hindi', 'English, Kannada', 'English, Tamil, Hindi', 'English, Telugu', 'English, Malayalam']),
    'Class X %': num(60, 96), 'Class XII %': num(55, 95), 'UG degree': pick(UG), 'UG %': num(55, 88), 'UG year of passing': 2025,
    'Current programme % (so far)': num(58, 85), 'Active backlogs': rnd() < 0.1 ? 1 : 0,
    'Ready to relocate': rnd() < 0.8 ? 'Yes' : 'No', 'Resume (Google Drive link)': `https://example.com/resume/demo-${i}.pdf`,
  });
}
const COMPANIES = [
  ['Northwind Retail', 'Retail', 'Bengaluru', 'Store Management Trainee', 4.2],
  ['Bluepeak Finance', 'BFSI', 'Mumbai', 'Relationship Manager', 5.0],
  ['Greenleaf Foods', 'FMCG', 'Chennai', 'Sales Officer', 4.5],
  ['Orbit Analytics', 'IT services', 'Hyderabad', 'Business Analyst', 6.0],
  ['Harbor Logistics', 'Logistics', 'Pune', 'Operations Executive', 3.8],
  ['Summit HR Partners', 'Consulting', 'Bengaluru', 'HR Associate', 4.0],
];
const STAGES = ['Applied', 'Shortlisted', 'Group Discussion', 'Personal Interview', 'Selected', 'Placed'];
const drives = COMPANIES.map(([c, ind, loc, role, ctc], k) => ({
  Company: c, Role: role, Type: 'Full-time', Status: k < 2 ? 'Open' : 'Completed', 'CTC (LPA)': ctc, Location: loc,
  'Apply by': k < 2 ? '2026-12-15' : `2026-${String(9 + (k % 3)).padStart(2, '0')}-10`, 'Drive date': k < 2 ? '2026-12-20' : `2026-${String(9 + (k % 3)).padStart(2, '0')}-18`, Openings: 5 + k * 2,
  Rounds: STAGES.join(' → '), Skills: pick(['Communication, Excel', 'Sales, Negotiation', 'SQL, Excel, Power BI', 'Recruitment, Communication']),
  'Role overview': `${role} at ${c}, a fictional ${ind} company used for this demo.`,
  'Key responsibilities': '- Work with the team on daily targets\n- Report weekly progress\n- Build relationships with clients',
  'Who should apply': '- MBA / PGDM 2025-27\n- Good communication skills',
}));
const companies = COMPANIES.map(([c, ind, city]) => ({ Company: c, Industry: ind, City: city, 'HR name': 'Demo HR', 'HR email': `hr@${c.toLowerCase().replace(/[^a-z]/g, '')}.example.com` }));
const apps = [];
for (const d of drives) {
  const pool = students.filter(() => rnd() < 0.35);
  for (const s of pool) {
    let stage = 'Applied';
    if (d.Status === 'Completed') { const r = rnd(); stage = r < 0.5 ? 'Applied' : r < 0.7 ? 'Shortlisted' : r < 0.82 ? 'Group Discussion' : r < 0.92 ? 'Personal Interview' : 'Selected'; }
    apps.push({ 'Register No': s['University register number'], Company: d.Company, Role: d.Role, Stage: stage });
  }
}
const sheet = (rows) => XLSX.utils.json_to_sheet(rows);
const wb = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(wb, sheet(students), 'Students');
XLSX.utils.book_append_sheet(wb, sheet(companies), 'Companies');
XLSX.utils.book_append_sheet(wb, sheet(drives), 'Drives');
XLSX.utils.book_append_sheet(wb, sheet(apps), 'Applications');
mkdirSync('demo', { recursive: true });
XLSX.writeFile(wb, 'demo/LSAWS-demo-data.xlsx');
console.log(`demo/LSAWS-demo-data.xlsx: ${students.length} students, ${companies.length} companies, ${drives.length} drives, ${apps.length} applications (all fictional)`);
