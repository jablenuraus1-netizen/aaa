import { PrismaClient } from '../server/generated/prisma';

const prisma = new PrismaClient();

async function main() {
  if ((await prisma.hospitalProfile.count()) === 0) {
    await prisma.hospitalProfile.create({ data: {} });
  }

  // Ensure a few multi-branch facilities exist
  if ((await prisma.branch.count()) < 3) {
    const branches = [
      { code: 'DHK-MAIN', name: 'Evercare Main Campus — Bashundhara', city: 'Dhaka', isMain: true },
      { code: 'CTG-EAST', name: 'Evercare Chattogram Medical Center', city: 'Chattogram', isMain: false },
      { code: 'SYL-NORTH', name: 'Evercare Sylhet Diagnostic Annex', city: 'Sylhet', isMain: false },
    ];
    for (const b of branches) {
      await prisma.branch.upsert({
        where: { code: b.code },
        update: {},
        create: b,
      });
    }
  }

  // Ensure a few backup & DR drill logs exist
  if ((await prisma.backupLog.count()) < 3) {
    const backups = [
      { fileName: 'evercare-hms-2026-12-20-nightly.db.gz', sizeBytes: 4194304, status: 'SUCCESS' },
      { fileName: 'evercare-hms-2026-12-21-nightly.db.gz', sizeBytes: 4325376, status: 'SUCCESS' },
      { fileName: 'evercare-hms-2026-12-22-snapshot.db.gz', sizeBytes: 4464640, status: 'SUCCESS' },
    ];
    for (const b of backups) {
      const exists = await prisma.backupLog.findFirst({ where: { fileName: b.fileName } });
      if (!exists) await prisma.backupLog.create({ data: b });
    }
  }

  if ((await prisma.disasterRecoveryDrill.count()) < 3) {
    const need = 3 - (await prisma.disasterRecoveryDrill.count());
    const drills = [
      { rtoMinutes: 14, rpoMinutes: 5, passed: true, drilledAt: new Date(Date.now() - 14 * 86400000) },
      { rtoMinutes: 11, rpoMinutes: 3, passed: true, drilledAt: new Date(Date.now() - 7 * 86400000) },
    ].slice(0, need);
    for (const d of drills) {
      await prisma.disasterRecoveryDrill.create({ data: d });
    }
  }

  // Ensure a few open recruitment requisitions exist
  if ((await prisma.recruitment.count()) < 4) {
    const jobs = [
      { jobTitle: 'ICU Staff Nurse (Critical Care)', department: 'Nursing', vacancies: 4, status: 'OPEN', applicants: 18 },
      { jobTitle: 'Consultant Radiologist (MRI/CT)', department: 'Radiology', vacancies: 1, status: 'INTERVIEWING', applicants: 7 },
    ];
    for (const j of jobs) {
      const exists = await prisma.recruitment.findFirst({ where: { jobTitle: j.jobTitle } });
      if (!exists) await prisma.recruitment.create({ data: j });
    }
  }

  // Ensure a few tax filings exist
  if ((await prisma.taxFiling.count()) < 4) {
    const filings = [
      { period: '2026-Q3', taxType: 'VAT', amount: 184200, status: 'FILED' },
      { period: '2026-Q4', taxType: 'GST', amount: 96500, status: 'PENDING' },
    ];
    for (const t of filings) {
      const exists = await prisma.taxFiling.findFirst({ where: { period: t.period, taxType: t.taxType } });
      if (!exists) await prisma.taxFiling.create({ data: t });
    }
  }

  // Ensure at least 2 active CHECKED_IN appointments exist today for live Receptionist queue/calling tokens
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const todayEnd = new Date();
  todayEnd.setHours(23, 59, 59, 999);
  const todayCheckedIn = await prisma.appointment.count({
    where: { status: 'CHECKED_IN', scheduledAt: { gte: todayStart, lte: todayEnd } },
  });
  if (todayCheckedIn < 2) {
    const patients = await prisma.patient.findMany({ where: { deletedAt: null }, take: 3 });
    const doctor = await prisma.employee.findFirst({ where: { designation: { contains: 'Doctor' } } }) ??
      (await prisma.employee.findFirst());
    if (patients.length >= 2 && doctor) {
      const needed = 2 - todayCheckedIn;
      for (let i = 0; i < needed; i++) {
        await prisma.appointment.create({
          data: {
            patientId: patients[i].id,
            doctorId: doctor.id,
            scheduledAt: new Date(Date.now() + (i + 1) * 15 * 60000),
            durationMin: 30,
            status: 'CHECKED_IN',
            visitType: 'OPD',
            queueNumber: 101 + i,
            reason: i === 0 ? 'Cardiac follow-up review' : 'General OPD consultation',
          },
        });
      }
    }
  }

  console.log('Extra demo domain fill complete.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
