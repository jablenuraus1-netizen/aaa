import { Router } from 'express';
import * as XLSX from 'xlsx';
import { prisma } from '../utils/prisma';
import { ok } from '../utils/response';
import { authenticate } from '../middleware/auth.middleware';
import { streamHospitalPdf } from '../services/pdf.service';

const router = Router();
router.use(authenticate);

const DOCTOR_ROLE_RE =
  /doctor|physician|consultant|surgeon|cardiolog|neurolog|pediatr|orthop|gynecol|dermat|radiolog|anesthes|oncolog|pulmon|gastro|intern/i;

function normalizeText(value: unknown): string {
  return String(value ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function matchesSearch(fields: Array<unknown>, rawQ: string, extraQ?: string): boolean {
  const hay = fields.map((f) => normalizeText(f)).filter(Boolean).join(' ');
  if (!hay) return false;
  const hayWords = hay.split(/[\s,.;:/()@\-_]+/).filter(Boolean);
  const needles = [rawQ, extraQ].map((n) => normalizeText(n)).filter(Boolean);
  for (const needle of needles) {
    if (hay.includes(needle)) return true;
    const tokens = needle.split(' ').filter(Boolean);
    if (tokens.length > 1 && tokens.every((tok) => hayWords.some((w) => w.startsWith(tok)))) {
      return true;
    }
  }
  return false;
}

router.get('/', async (req, res) => {
  const rawQ = String(req.query.q ?? '').trim().slice(0, 120);
  const q = rawQ.toLowerCase();
  const parsedLimit = Number(req.query.limit ?? 5);
  const limitPerGroup = Math.min(8, Math.max(2, Number.isFinite(parsedLimit) ? Math.floor(parsedLimit) : 5));

  if (!rawQ) {
    // Return top featured patients & doctors when palette opens empty
    const [patients, employees] = await Promise.all([
      prisma.patient.findMany({
        where: { deletedAt: null },
        take: 4,
        orderBy: { updatedAt: 'desc' },
        select: { id: true, patientCode: true, firstName: true, lastName: true, phone: true, bloodGroup: true },
      }),
      prisma.employee.findMany({
        where: { deletedAt: null, status: 'ACTIVE' },
        take: 24,
        orderBy: { firstName: 'asc' },
        select: {
          id: true,
          employeeCode: true,
          firstName: true,
          lastName: true,
          designation: true,
          specialization: true,
          department: { select: { name: true } },
        },
      }),
    ]);

    const doctors = employees
      .filter((e) => DOCTOR_ROLE_RE.test(`${e.designation ?? ''} ${e.specialization ?? ''} ${e.department?.name ?? ''}`))
      .slice(0, 4);

    return ok(res, {
      query: rawQ,
      patients,
      doctors,
      appointments: [],
      invoices: [],
      prescriptions: [],
      labOrders: [],
      inventory: [],
    });
  }

  // Reject pure SQL LIKE wildcard inputs (e.g. "%%%" or "___") immediately
  if (/^[%_\s]+$/.test(rawQ)) {
    return ok(res, {
      query: rawQ,
      patients: [],
      doctors: [],
      appointments: [],
      invoices: [],
      prescriptions: [],
      labOrders: [],
      inventory: [],
    });
  }

  const strippedDoctorQ = rawQ.replace(/^dr\.?\s+/i, '').trim();
  const personQ = strippedDoctorQ || rawQ;
  const parts = personQ.split(/\s+/).filter(Boolean);
  const firstTerm = parts[0] ?? personQ;
  const lastTerm = parts[parts.length - 1] ?? personQ;
  const isDoctorPrefixOnly = /^dr\.?$/i.test(rawQ);
  const fetchTake = Math.max(30, limitPerGroup * 6);

  const [patients, employees, appointments, invoices, prescriptions, labOrders, inventory] = await Promise.all([
    prisma.patient.findMany({
      where: {
        deletedAt: null,
        OR: [
          { firstName: { contains: firstTerm } },
          { lastName: { contains: personQ } },
          { lastName: { contains: lastTerm } },
          { patientCode: { contains: rawQ } },
          { phone: { contains: rawQ } },
          { bloodGroup: { contains: rawQ } },
          { email: { contains: rawQ } },
          { city: { contains: rawQ } },
        ],
      },
      take: fetchTake,
      orderBy: { updatedAt: 'desc' },
      select: {
        id: true,
        patientCode: true,
        firstName: true,
        lastName: true,
        phone: true,
        email: true,
        bloodGroup: true,
        gender: true,
        city: true,
      },
    }),

    prisma.employee.findMany({
      where: {
        deletedAt: null,
        OR: [
          { firstName: { contains: firstTerm } },
          { lastName: { contains: lastTerm } },
          { employeeCode: { contains: rawQ } },
          { designation: { contains: rawQ } },
          { specialization: { contains: rawQ } },
          { email: { contains: rawQ } },
          { department: { name: { contains: rawQ } } },
          ...(isDoctorPrefixOnly
            ? [
                { designation: { contains: 'Doctor' } },
                { designation: { contains: 'Consultant' } },
                { designation: { contains: 'Physician' } },
                { designation: { contains: 'Surgeon' } },
                { licenseNumber: { startsWith: 'BMDC' } },
              ]
            : []),
        ],
      },
      take: fetchTake,
      orderBy: { firstName: 'asc' },
      select: {
        id: true,
        employeeCode: true,
        firstName: true,
        lastName: true,
        email: true,
        designation: true,
        specialization: true,
        licenseNumber: true,
        status: true,
        department: { select: { name: true } },
      },
    }),

    prisma.appointment.findMany({
      where: {
        deletedAt: null,
        OR: [
          { status: { contains: rawQ } },
          { reason: { contains: rawQ } },
          { visitType: { contains: rawQ } },
          { patient: { firstName: { contains: firstTerm } } },
          { patient: { lastName: { contains: lastTerm } } },
          { patient: { patientCode: { contains: rawQ } } },
          { doctor: { firstName: { contains: firstTerm } } },
          { doctor: { lastName: { contains: lastTerm } } },
        ],
      },
      take: fetchTake,
      orderBy: { scheduledAt: 'desc' },
      select: {
        id: true,
        scheduledAt: true,
        status: true,
        visitType: true,
        reason: true,
        patient: { select: { id: true, firstName: true, lastName: true, patientCode: true } },
        doctor: { select: { id: true, firstName: true, lastName: true } },
      },
    }),

    prisma.invoice.findMany({
      where: {
        OR: [
          { invoiceCode: { contains: rawQ } },
          { status: { contains: rawQ } },
          { patient: { firstName: { contains: firstTerm } } },
          { patient: { lastName: { contains: lastTerm } } },
          { patient: { patientCode: { contains: rawQ } } },
        ],
      },
      take: fetchTake,
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        invoiceCode: true,
        totalAmount: true,
        paidAmount: true,
        status: true,
        createdAt: true,
        patient: { select: { id: true, firstName: true, lastName: true, patientCode: true } },
      },
    }),

    prisma.prescription.findMany({
      where: {
        deletedAt: null,
        OR: [
          { status: { contains: rawQ } },
          { notes: { contains: rawQ } },
          { patient: { firstName: { contains: firstTerm } } },
          { patient: { lastName: { contains: lastTerm } } },
          { patient: { patientCode: { contains: rawQ } } },
          { doctor: { firstName: { contains: firstTerm } } },
          { doctor: { lastName: { contains: lastTerm } } },
          { items: { some: { medicineName: { contains: rawQ } } } },
        ],
      },
      take: fetchTake,
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        status: true,
        createdAt: true,
        notes: true,
        patient: { select: { id: true, firstName: true, lastName: true, patientCode: true } },
        doctor: { select: { firstName: true, lastName: true } },
        items: { take: 4, select: { medicineName: true } },
      },
    }),

    prisma.labOrder.findMany({
      where: {
        OR: [
          { orderCode: { contains: rawQ } },
          { status: { contains: rawQ } },
          { priority: { contains: rawQ } },
          { patient: { firstName: { contains: firstTerm } } },
          { patient: { lastName: { contains: lastTerm } } },
          { patient: { patientCode: { contains: rawQ } } },
          { items: { some: { labTest: { name: { contains: rawQ } } } } },
        ],
      },
      take: fetchTake,
      orderBy: { orderedAt: 'desc' },
      select: {
        id: true,
        orderCode: true,
        status: true,
        priority: true,
        orderedAt: true,
        patient: { select: { id: true, firstName: true, lastName: true, patientCode: true } },
        items: { take: 4, select: { labTest: { select: { name: true } } } },
      },
    }),

    prisma.medicine.findMany({
      where: {
        deletedAt: null,
        OR: [
          { code: { contains: rawQ } },
          { name: { contains: rawQ } },
          { genericName: { contains: rawQ } },
          { category: { contains: rawQ } },
          { strength: { contains: rawQ } },
        ],
      },
      take: fetchTake,
      orderBy: { name: 'asc' },
      select: {
        id: true,
        code: true,
        name: true,
        genericName: true,
        category: true,
        strength: true,
        unitPrice: true,
        reorderLevel: true,
        batches: { select: { quantity: true } },
      },
    }),
  ]);

  const filteredPatients = patients
    .filter((p) =>
      matchesSearch(
        [p.firstName, p.lastName, p.patientCode, p.phone, p.email, p.bloodGroup, p.city],
        q,
      ),
    )
    .slice(0, limitPerGroup);

  const filteredEmployees = employees
    .filter((e) => {
      const isDoc =
        DOCTOR_ROLE_RE.test(`${e.designation ?? ''} ${e.specialization ?? ''}`) ||
        /^BMDC/i.test(e.licenseNumber ?? '');
      if (isDoctorPrefixOnly && isDoc) return true;
      return matchesSearch(
        [
          isDoc ? 'Dr.' : '',
          e.firstName,
          e.lastName,
          e.employeeCode,
          e.email,
          e.designation,
          e.specialization,
          e.department?.name,
        ],
        q,
        strippedDoctorQ,
      );
    })
    .slice(0, limitPerGroup);

  const filteredAppointments = appointments
    .filter((a) =>
      matchesSearch(
        [
          a.status,
          a.reason,
          a.visitType,
          a.patient.firstName,
          a.patient.lastName,
          a.patient.patientCode,
          'Dr.',
          a.doctor.firstName,
          a.doctor.lastName,
        ],
        q,
        strippedDoctorQ,
      ),
    )
    .slice(0, limitPerGroup);

  const filteredInvoices = invoices
    .filter((inv) =>
      matchesSearch(
        [inv.invoiceCode, inv.status, inv.patient.firstName, inv.patient.lastName, inv.patient.patientCode],
        q,
      ),
    )
    .slice(0, limitPerGroup);

  const filteredPrescriptions = prescriptions
    .filter((rx) =>
      matchesSearch(
        [
          rx.status,
          rx.notes,
          rx.patient.firstName,
          rx.patient.lastName,
          rx.patient.patientCode,
          'Dr.',
          rx.doctor.firstName,
          rx.doctor.lastName,
          ...rx.items.map((i) => i.medicineName),
        ],
        q,
        strippedDoctorQ,
      ),
    )
    .slice(0, limitPerGroup);

  const filteredLabOrders = labOrders
    .filter((lo) =>
      matchesSearch(
        [
          lo.orderCode,
          lo.status,
          lo.priority,
          lo.patient.firstName,
          lo.patient.lastName,
          lo.patient.patientCode,
          ...lo.items.map((i) => i.labTest.name),
        ],
        q,
      ),
    )
    .slice(0, limitPerGroup);

  const filteredInventory = inventory
    .filter((m) => matchesSearch([m.code, m.name, m.genericName, m.category, m.strength], q))
    .slice(0, limitPerGroup)
    .map((m) => ({
      id: m.id,
      code: m.code,
      name: m.name,
      genericName: m.genericName,
      category: m.category,
      strength: m.strength,
      unitPrice: m.unitPrice,
      reorderLevel: m.reorderLevel,
      totalQty: m.batches.reduce((sum, b) => sum + b.quantity, 0),
    }));

  return ok(res, {
    query: rawQ,
    patients: filteredPatients,
    doctors: filteredEmployees,
    appointments: filteredAppointments,
    invoices: filteredInvoices,
    prescriptions: filteredPrescriptions,
    labOrders: filteredLabOrders,
    inventory: filteredInventory,
  });
});

// Generic filtered-table export endpoints for MasterTable (CSV/XLSX/PDF)
router.post('/export/excel', async (req, res) => {
  const filename = String(req.body?.filename ?? 'export').replace(/[^a-z0-9-_]/gi, '-').toLowerCase();
  const rows = Array.isArray(req.body?.rows) ? req.body.rows : [];
  const safeRows: Record<string, unknown>[] = rows.slice(0, 5000).map((r: unknown) =>
    r && typeof r === 'object' ? (r as Record<string, unknown>) : { Value: String(r ?? '') },
  );
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(
    safeRows.length > 0 ? safeRows : [{ Message: 'No records matched current filters' }],
  );
  XLSX.utils.book_append_sheet(wb, ws, 'Data');
  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}.xlsx"`);
  res.send(buf);
});

router.post('/export/pdf', async (req, res) => {
  const title = String(req.body?.title ?? 'Evercare HMS Report').slice(0, 80);
  const filename = String(req.body?.filename ?? 'export').replace(/[^a-z0-9-_]/gi, '-').toLowerCase();
  const headers: string[] = Array.isArray(req.body?.headers) ? req.body.headers.map((h: unknown) => String(h)) : [];
  const rows: string[][] = Array.isArray(req.body?.rows)
    ? req.body.rows.slice(0, 500).map((r: unknown) => (Array.isArray(r) ? r.map((c) => String(c ?? '')) : []))
    : [];

  streamHospitalPdf(res, filename, title, (doc) => {
    const startX = 42;
    let y = 132;
    const usableW = doc.page.width - startX * 2;
    const colCount = Math.max(1, headers.length);
    const colW = usableW / colCount;

    doc.fontSize(8).font('Helvetica-Bold').fillColor('#232A3F');
    headers.forEach((h, i) => {
      doc.text(h.slice(0, 22), startX + i * colW, y, { width: colW - 4, lineBreak: false, ellipsis: true });
    });
    y += 14;
    doc.moveTo(startX, y).lineTo(startX + usableW, y).strokeColor('#CBD5E1').lineWidth(0.75).stroke();
    y += 6;

    doc.font('Helvetica').fontSize(7.5).fillColor('#334155');
    for (const row of rows) {
      if (y > doc.page.height - 56) {
        doc.addPage();
        y = 48;
      }
      row.forEach((cell, i) => {
        doc.text(String(cell ?? '—').slice(0, 32), startX + i * colW, y, {
          width: colW - 4,
          lineBreak: false,
          ellipsis: true,
        });
      });
      y += 13;
    }

    if (rows.length === 0) {
      doc.fontSize(9).fillColor('#64748B').text('No records matched the selected filters.', startX, y + 8);
    }
  });
});

export default router;
