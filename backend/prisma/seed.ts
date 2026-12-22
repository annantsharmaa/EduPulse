import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  if(process.env.NODE_ENV==='production') throw new Error('Demo seed is disabled in production');
  console.log('🌱 Seeding fictional demo data...');

  // Create departments
  const cse = await prisma.department.upsert({
    where: { code: 'CSE' },
    update: {},
    create: { name: 'Computer Science & Engineering', code: 'CSE', description: 'CSE Department' },
  });

  const ece = await prisma.department.upsert({
    where: { code: 'ECE' },
    update: {},
    create: { name: 'Electronics & Communication', code: 'ECE', description: 'ECE Department' },
  });

  const me = await prisma.department.upsert({
    where: { code: 'ME' },
    update: {},
    create: { name: 'Mechanical Engineering', code: 'ME', description: 'ME Department' },
  });

  // Create ADMIN
  const adminPassword = await bcrypt.hash('Admin@123', 12);
  await prisma.user.upsert({
    where: { email: 'admin@edupulse.com' },
    update: {},
    create: {
      email: 'admin@edupulse.com',
      passwordHash: adminPassword,
      role: 'ADMIN',
      firstName: 'Vikram',
      lastName: 'Patel',
      isVerified: true,
    },
  });
  console.log('✅ Admin created');

  // Create FACULTY
  const facultyPassword = await bcrypt.hash('Faculty@123', 12);
  const facultyUser = await prisma.user.upsert({
    where: { email: 'faculty@edupulse.com' },
    update: {},
    create: {
      email: 'faculty@edupulse.com',
      passwordHash: facultyPassword,
      role: 'FACULTY',
      firstName: 'Rajesh',
      lastName: 'Kumar',
      isVerified: true,
    },
  });

  // Create faculty profile
  await prisma.faculty.upsert({
    where: { userId: facultyUser.id },
    update: {},
    create: {
      userId: facultyUser.id,
      departmentId: cse.id,
      designation: 'Professor',
      qualification: ['PhD Computer Science'],
      experience: 15,
      specialization: ['AI', 'Machine Learning'],
      joiningDate: new Date('2018-01-15'),
    },
  });
  console.log('✅ Faculty created');

  // Create HOD
  const hodPassword = await bcrypt.hash('HOD@123', 12);
  const hodUser = await prisma.user.upsert({
    where: { email: 'hod@edupulse.com' },
    update: { role: 'HOD' },
    create: {
      email: 'hod@edupulse.com',
      passwordHash: hodPassword,
      role: 'HOD',
      firstName: 'Rajesh',
      lastName: 'Kumar',
      isVerified: true,
    },
  });

  // Create HOD faculty profile (same person but with HOD designation)
  await prisma.faculty.upsert({
    where: { userId: hodUser.id },
    update: { designation: 'Professor & HOD' },
    create: {
      userId: hodUser.id,
      departmentId: cse.id,
      designation: 'Professor & HOD',
      qualification: ['PhD Computer Science', 'MTech AI'],
      experience: 15,
      specialization: ['AI', 'ML', 'Data Science'],
      joiningDate: new Date('2018-01-15'),
    },
  });
  console.log('✅ HOD created');

  // Create STUDENT
  const studentPassword = await bcrypt.hash('Student@123', 12);
  const studentUser = await prisma.user.upsert({
    where: { email: 'student@edupulse.com' },
    update: {},
    create: {
      email: 'student@edupulse.com',
      passwordHash: studentPassword,
      role: 'STUDENT',
      firstName: 'Ananya',
      lastName: 'Sharma',
      isVerified: true,
    },
  });

  // Create student profile
  await prisma.student.upsert({
    where: { rollNumber: '2021CSE045' },
    update: {},
    create: {
      userId: studentUser.id,
      rollNumber: '2021CSE045',
      departmentId: cse.id,
      semester: 5,
      admissionYear: 2021,
      dob: new Date('2002-03-15'),
      gender: 'FEMALE',
      guardianName: 'Rajesh Sharma',
      guardianPhone: null,
      address: 'Fictional demo address',
      city: 'Bengaluru',
      state: 'Karnataka',
    },
  });
  console.log('✅ Student created');

  // Create second student (for parent with 2 children)
  const student2Password = await bcrypt.hash('Student@123', 12);
  const student2User = await prisma.user.upsert({
    where: { email: 'rohan@edupulse.com' },
    update: {},
    create: {
      email: 'rohan@edupulse.com',
      passwordHash: student2Password,
      role: 'STUDENT',
      firstName: 'Rohan',
      lastName: 'Sharma',
      isVerified: true,
    },
  });

  await prisma.student.upsert({
    where: { rollNumber: '2023CSE012' },
    update: {},
    create: {
      userId: student2User.id,
      rollNumber: '2023CSE012',
      departmentId: cse.id,
      semester: 3,
      admissionYear: 2023,
      dob: new Date('2004-07-20'),
      gender: 'MALE',
      guardianName: 'Rajesh Sharma',
      guardianPhone: null,
      address: 'Fictional demo address',
      city: 'Bengaluru',
      state: 'Karnataka',
    },
  });
  console.log('✅ Second student created');

  // Create PARENT
  const parentPassword = await bcrypt.hash('Parent@123', 12);
  const parentUser=await prisma.user.upsert({
    where: { email: 'parent@edupulse.com' },
    update: {},
    create: {
      email: 'parent@edupulse.com',
      passwordHash: parentPassword,
      role: 'PARENT',
      firstName: 'Rajesh',
      lastName: 'Sharma',
      isVerified: true,
    },
  });
  const student=await prisma.student.findUniqueOrThrow({where:{userId:studentUser.id}});
  const parent=await prisma.parent.upsert({where:{userId:parentUser.id},update:{studentId:student.id},create:{userId:parentUser.id,studentId:student.id,relation:'Guardian'}});
  await prisma.guardianLink.upsert({where:{parentId_studentId:{parentId:parent.id,studentId:student.id}},create:{parentId:parent.id,studentId:student.id,relation:'Guardian'},update:{}});
  const faculty=await prisma.faculty.findUniqueOrThrow({where:{userId:facultyUser.id}});
  const course=await prisma.course.upsert({where:{code:'DEMO-BTECH'},update:{},create:{code:'DEMO-BTECH',name:'Demo B.Tech',departmentId:cse.id,duration:4,totalCredits:160}});
  let semester=await prisma.semester.findFirst({where:{courseId:course.id,semesterNo:5}});
  if(!semester) semester=await prisma.semester.create({data:{courseId:course.id,semesterNo:5,startDate:new Date(Date.now()-180*86400000),endDate:new Date(Date.now()+180*86400000)}});
  const subject=await prisma.subject.upsert({where:{code:'DEMO-CSE301'},update:{facultyId:faculty.id},create:{code:'DEMO-CSE301',name:'Data Structures',credits:4,departmentId:cse.id,semesterId:semester.id,facultyId:faculty.id}});
  await prisma.enrollment.upsert({where:{studentId_subjectId:{studentId:student.id,subjectId:subject.id}},update:{isActive:true},create:{studentId:student.id,subjectId:subject.id}});
  const day=new Date('2026-12-01');
  await prisma.attendance.upsert({where:{studentId_subjectId_date_period:{studentId:student.id,subjectId:subject.id,date:day,period:1}},update:{},create:{studentId:student.id,subjectId:subject.id,date:day,status:'PRESENT'}});
  if(!await prisma.mark.findFirst({where:{studentId:student.id,subjectId:subject.id,examType:'MIDTERM'}})) await prisma.mark.create({data:{studentId:student.id,subjectId:subject.id,examType:'MIDTERM',marks:32,totalMarks:40,percentage:80}});
  if(!await prisma.timetable.findFirst({where:{subjectId:subject.id}})) await prisma.timetable.create({data:{subjectId:subject.id,facultyId:faculty.id,semester:5,dayOfWeek:'MONDAY',startTime:'10:00',endTime:'11:00',room:'DEMO-101'}});
  if(!await prisma.assignment.findFirst({where:{subjectId:subject.id,title:'Demo: binary trees'}})) await prisma.assignment.create({data:{subjectId:subject.id,title:'Demo: binary trees',description:'Explain traversal using a small example.',deadline:new Date(Date.now()+60*86400000),maxMarks:20}});
  if(!await prisma.feePayment.findFirst({where:{studentId:student.id,type:'TUITION'}})) await prisma.feePayment.create({data:{studentId:student.id,type:'TUITION',amount:10000,dueDate:new Date('2027-01-15'),status:'PENDING'}});
  console.log('✅ Parent linked and fictional academic records seeded');

  console.log('🎉 Database seeded successfully!');
  console.log('');
  console.log('📋 Login Credentials:');
  console.log('  Admin:   admin@edupulse.com / Admin@123');
  console.log('  Faculty: faculty@edupulse.com / Faculty@123');
  console.log('  Student: student@edupulse.com / Student@123');
  console.log('  Parent:  parent@edupulse.com / Parent@123');
  console.log('  HOD:     hod@edupulse.com / HOD@123');
}

main()
  .catch((e) => {
    console.error('❌ Error seeding:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
