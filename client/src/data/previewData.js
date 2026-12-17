/**
 * Phase 2 preview data.
 *
 * There is no queue backend yet, so every dashboard number below is
 * sample UI data. Pages that render it must label it "Preview data".
 * Later phases replace this module with real API responses.
 */

export const currentToken = {
  number: "A-104",
  service: "General Consultation",
  organization: "City Care Hospital",
  position: 4,
  peopleAhead: 3,
  nowServing: "A-101",
  estimatedWaitMinutes: 18,
  status: "Waiting",
  progress: 62,
};

export const userStats = [
  { label: "Active Tokens", value: "2", hint: "1 turn approaching" },
  { label: "Completed Visits", value: "14", hint: "This month" },
  { label: "Average Waiting Time", value: "16 min", hint: "Across all visits" },
  { label: "Total Visits", value: "21", hint: "Since joining" },
];

export const tokens = [
  { id: "A-104", service: "General Consultation", organization: "City Care Hospital", date: "18 Dec 2026", time: "10:30 AM", position: 4, wait: "18 min", status: "Waiting" },
  { id: "B-217", service: "Account Services", organization: "Metro Bank — Raj Nagar", date: "18 Dec 2026", time: "12:15 PM", position: 9, wait: "35 min", status: "Waiting" },
  { id: "A-098", service: "General Consultation", organization: "City Care Hospital", date: "16 Dec 2026", time: "09:40 AM", position: 0, wait: "—", status: "Completed" },
  { id: "C-052", service: "Document Verification", organization: "City Service Centre", date: "14 Dec 2026", time: "11:05 AM", position: 0, wait: "—", status: "Completed" },
  { id: "B-201", service: "Loan Enquiry", organization: "Metro Bank — Raj Nagar", date: "12 Dec 2026", time: "03:20 PM", position: 0, wait: "—", status: "Cancelled" },
  { id: "D-031", service: "Pharmacy Pickup", organization: "City Care Hospital", date: "10 Dec 2026", time: "06:45 PM", position: 0, wait: "—", status: "Completed" },
];

export const notifications = [
  { id: 1, title: "Your turn is approaching", body: "Token A-104 is now 4th in line at City Care Hospital. Estimated wait: 18 minutes.", time: "10 min ago", type: "turn", read: false },
  { id: 2, title: "Token confirmed", body: "Token B-217 for Account Services at Metro Bank has been confirmed.", time: "1 hour ago", type: "token", read: false },
  { id: 3, title: "Visit completed", body: "Your General Consultation visit (A-098) was completed. Thank you for using QueueLess.", time: "2 days ago", type: "completed", read: true },
  { id: 4, title: "Queue update", body: "Waiting time at City Service Centre is shorter than usual right now.", time: "4 days ago", type: "update", read: true },
];

export const adminStats = [
  { label: "Total Visitors Today", value: "486", hint: "+12% vs yesterday" },
  { label: "Active Queues", value: "8", hint: "Across 4 departments" },
  { label: "Completed Tokens", value: "392", hint: "81% completion rate" },
  { label: "Average Waiting Time", value: "14 min", hint: "Target: under 20 min" },
];

export const queueActivity = [
  { time: "9 AM", joined: 42, completed: 31 },
  { time: "10 AM", joined: 68, completed: 54 },
  { time: "11 AM", joined: 85, completed: 72 },
  { time: "12 PM", joined: 74, completed: 69 },
  { time: "1 PM", joined: 58, completed: 61 },
  { time: "2 PM", joined: 66, completed: 63 },
  { time: "3 PM", joined: 79, completed: 70 },
  { time: "4 PM", joined: 61, completed: 66 },
];

export const weeklyVisitors = [
  { day: "Mon", visitors: 412 },
  { day: "Tue", visitors: 438 },
  { day: "Wed", visitors: 465 },
  { day: "Thu", visitors: 449 },
  { day: "Fri", visitors: 502 },
  { day: "Sat", visitors: 486 },
  { day: "Sun", visitors: 358 },
];

export const serviceDistribution = [
  { name: "Consultation", value: 186 },
  { name: "Account Services", value: 124 },
  { name: "Document Verification", value: 92 },
  { name: "Pharmacy", value: 84 },
];

export const counters = [
  { id: "Counter 1", service: "General Consultation", staff: "Priya Sharma", serving: "A-101", waiting: 12, status: "Active" },
  { id: "Counter 2", service: "General Consultation", staff: "Rahul Verma", serving: "A-102", waiting: 9, status: "Active" },
  { id: "Counter 3", service: "Account Services", staff: "Sneha Gupta", serving: "B-208", waiting: 15, status: "Busy" },
  { id: "Counter 4", service: "Document Verification", staff: "Amit Singh", serving: "C-047", waiting: 4, status: "Active" },
];

export const staffOverview = [
  { name: "Priya Sharma", role: "Counter 1 · Consultation", servedToday: 58, status: "Active" },
  { name: "Rahul Verma", role: "Counter 2 · Consultation", servedToday: 51, status: "Active" },
  { name: "Sneha Gupta", role: "Counter 3 · Account Services", servedToday: 47, status: "Busy" },
  { name: "Amit Singh", role: "Counter 4 · Verification", servedToday: 39, status: "On break" },
];

export const waitingList = [
  { id: "A-103", name: "Preview Visitor", service: "General Consultation", joinedAt: "10:12 AM", wait: "22 min" },
  { id: "A-104", name: "Preview Visitor", service: "General Consultation", joinedAt: "10:18 AM", wait: "16 min" },
  { id: "A-105", name: "Preview Visitor", service: "General Consultation", joinedAt: "10:24 AM", wait: "10 min" },
  { id: "A-106", name: "Preview Visitor", service: "General Consultation", joinedAt: "10:31 AM", wait: "3 min" },
];
