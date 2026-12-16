export interface SeedStudentRecord {
  rollNumber: string;
  email: string;
  displayName: string;
  department: string;
  phone: string;
  emergencyContact: string;
}

const FIRST_NAMES = [
  'Aarav', 'Aditi', 'Akash', 'Ananya', 'Arjun', 'Bhavana', 'Charan', 'Deepika', 'Devansh', 'Divya',
  'Eshaan', 'Farhan', 'Gautam', 'Harika', 'Harsha', 'Ishaan', 'Jahnavi', 'Karthik', 'Kavya', 'Keerthi',
  'Kiran', 'Lakshmi', 'Madhav', 'Manasa', 'Meghana', 'Mohan', 'Nandini', 'Naveen', 'Neha', 'Nikhil',
  'Nithya', 'Pavan', 'Pooja', 'Pranav', 'Prashanth', 'Priya', 'Rahul', 'Rajesh', 'Rakesh', 'Ramya',
  'Rishabh', 'Rohan', 'Rohith', 'Sahithi', 'Sai', 'Sandeep', 'Sanjana', 'Sathwik', 'Shravani', 'Shreya',
  'Siddharth', 'Sindhu', 'Sneha', 'Sowmya', 'Sravan', 'Srikanth', 'Srinivas', 'Srishti', 'Subhash', 'Suhas',
  'Sumanth', 'Supriya', 'Surya', 'Swathi', 'Tanvi', 'Tarun', 'Teja', 'Tejaswi', 'Uday', 'Vaishnavi',
  'Vamshi', 'Varun', 'Vasanth', 'Venkat', 'Vidya', 'Vignesh', 'Vijay', 'Vikas', 'Vikram', 'Vinay',
  'Vineeth', 'Vishal', 'Vishnu', 'Vivek', 'Yashwanth', 'Yamini', 'Zoya', 'Abhinav', 'Aishwarya', 'Akhila',
  'Amrutha', 'Anirudh', 'Anusha', 'Ashwin', 'Chaitanya', 'Deekshitha', 'Dinesh', 'Gowtham', 'Hemanth',
];

const LAST_NAMES = [
  'Reddy', 'Sharma', 'Rao', 'Nair', 'Verma', 'Patel', 'Kulkarni', 'Choudhary', 'Naidu', 'Goud',
  'Babu', 'Prasad', 'Murthy', 'Varma', 'Gupta', 'Iyer', 'Menon', 'Kumar', 'Singh', 'Joshi',
  'Desai', 'Mehta', 'Pillai', 'Bhat', 'Shetty', 'Sastry', 'Chakravarthy', 'Kamat', 'Raju', 'Das',
];

export const SEED_STUDENT_ROSTER: SeedStudentRecord[] = Array.from({ length: 99 }, (_, index) => {
  const num = String(index + 1).padStart(2, '0');
  const rollLower = `247y1a67${num}`;
  const rollUpper = rollLower.toUpperCase();
  const firstName = FIRST_NAMES[index % FIRST_NAMES.length];
  const lastName = LAST_NAMES[(index * 3 + Math.floor(index / 10)) % LAST_NAMES.length];
  const phoneSuffix = String(100000 + index * 1021).slice(0, 6);

  return {
    rollNumber: rollUpper,
    email: `${rollLower}@campuscore.edu`,
    displayName: `${firstName} ${lastName}`,
    department: 'CSE (Data Science) · II B.Tech',
    phone: `+91 9848${phoneSuffix}`,
    emergencyContact: `Parent / Guardian of ${firstName} (${rollUpper}) · +91 9440${phoneSuffix}`,
  };
});
