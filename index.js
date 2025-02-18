const express = require('express');
const multer = require('multer');
const nodemailer = require('nodemailer');
const xlsx = require('xlsx');
const backoff = require('exponential-backoff');
require('dotenv').config();

const app = express();
const upload = multer({ storage: multer.memoryStorage() });

app.use(express.json());
app.use(express.static('public'));

// Email configuration variables
let emailTransporter = null;
let lastConnectionTime = null;
const CONNECTION_TIMEOUT = 1000 * 60 * 30; // 30 minutes

// Email transport management
async function getEmailTransporter(email, password) {
  try {
    // Check if we have a valid existing connection
    if (emailTransporter && lastConnectionTime && 
        (Date.now() - lastConnectionTime < CONNECTION_TIMEOUT)) {
      return { success: true, transporter: emailTransporter };
    }

    // Create new connection if needed
    emailTransporter = nodemailer.createTransport({
      host: 'smtp.gmail.com',
      port: 465,
      secure: true,
      auth: { user: email, pass: password },
      tls: { rejectUnauthorized: true },
      pool: true, // Enable connection pooling
      maxConnections: 1, // Limit to one connection
      maxMessages: 100, // Limit messages per connection
      rateDelta: 1000, // Minimum time between messages (1 second)
      rateLimit: 30, // Maximum messages per rateDelta
    });

    // Verify connection
    await emailTransporter.verify();
    lastConnectionTime = Date.now();
    
    return { success: true, transporter: emailTransporter };
  } catch (error) {
    emailTransporter = null;
    lastConnectionTime = null;
    
    console.error('Transporter setup error:', {
      message: error.message,
      code: error.code
    });

    if (error.code === 'ESOCKET') {
      return {
        success: false,
        error: 'Unable to connect to Gmail SMTP server. Please check your internet connection.'
      };
    }
    
    if (error.code === 'EAUTH') {
      return {
        success: false,
        error: `Invalid Gmail credentials. Please check your email and App Password.
          To generate an App Password:
          1. Enable 2-Step Verification in your Google Account
          2. Go to Google Account → Security → App Passwords
          3. Generate a new App Password for Mail
          4. Use the 16-character password provided by Google`
      };
    }

    return { 
      success: false, 
      error: `Email configuration error: ${error.message}`
    };
  }
}

let count = 1

// Email sending with retry logic
async function sendEmailWithRetry(mailOptions, retries = 3) {
  const backoffOptions = {
    numOfAttempts: retries,
    startingDelay: 1000,
    timeMultiple: 2,
    maxDelay: 10000
  };

  return backoff.backOff(
    async () => {
      try {
        const result = await emailTransporter.sendMail(mailOptions);
        console.log(`Email sent to ${mailOptions.to} count: ${count}`);
        count++;
        return result;
      } catch (error) {
        if (error.code === 'EAUTH' || error.code === 'ESOCKET') {
          // Force connection refresh on auth errors
          emailTransporter = null;
          lastConnectionTime = null;
        }
        throw error; // Rethrow to trigger retry
      }
    },
    backoffOptions
  );
}

// Validate email configuration
app.post('/validate-email-config', async (req, res) => {
  const { email, password } = req.body;

  if (!email.endsWith('@gmail.com')) {
    return res.status(400).json({
      success: false,
      error: 'Only Gmail accounts are supported'
    });
  }
  
  try {
    const result = await getEmailTransporter(email, password);
    res.json({ success: result.success, error: result.error });
  } catch (error) {
    console.error('Detailed validation error:', {
      message: error.message,
      stack: error.stack,
      code: error.code
    });
    
    res.status(500).json({ 
      success: false, 
      error: `Server error validating email: ${error.message}`
    });
  }
});

// Handle file upload
// app.post('/upload', upload.single('file'), async (req, res) => {
//   try {
//     if (!req.file) {
//       return res.status(400).json({ 
//         success: false, 
//         error: 'No file uploaded' 
//       });
//     }

//     const workbook = xlsx.read(req.file.buffer, { type: 'buffer' });
//     const sheetName = workbook.SheetNames[0];
//     const students = xlsx.utils.sheet_to_json(workbook.Sheets[sheetName]);

//     // Validate and transform student data
//     const validatedStudents = students.map(student => {
//       // Get all subject-related fields
//       const subjectFields = Object.keys(student)
//         .filter(key => key.toLowerCase().startsWith('subjectname'));
      
//       // Extract subject numbers from field names
//       const subjectNumbers = [...new Set(subjectFields.map(field => 
//         field.replace(/[^0-9]/g, '')
//       ))];

//       // Process subjects with all related attributes
//       const subjects = subjectNumbers.map(num => {
//         const subjectName = student[`subjectName${num}`] || '';
//         const marks = student[`mark${num}`];
//         const code = student[`subjectCode${num}`];
//         const examDate = student[`subjectExamDate${num}`];

//         // Only include subject if it has both a name and at least one other field
//         if (subjectName && (marks || code || examDate)) {
//           return {
//             name: subjectName,
//             marks: parseFloat(marks) || 0,
//             code: code || 'N/A',
//             examDate: examDate || null
//           };
//         }
//         return null;
//       })
//       .filter(subject => subject !== null); // Remove null entries

//       // Return transformed student object with all attributes
//       return {
//         name: student.Name || student.name,
//         email: student.Email || student.email,
//         rollNumber: student.RollNumber || student.rollNumber || 'N/A',
//         collegeName: student.collegeName || student.CollegeName || 'N/A',
//         programName: student.programName || student.ProgramName || 'N/A',
//         examName: student.examName || student.ExamName || 'N/A',
//         semester: student.semester || student.Semester || 'N/A',
//         examMonth: student.examMonth || student.examMonth || 'N/A',
//         examYear: student.examYear || student.examYear || 'N/A',
//         departmentName: student.departmentName || student.DepartmentName || 'N/A',
//         subjects
//       };
//     });

//     // console.log("validatedStudents", validatedStudents)

//     // Validate required fields and data format
//     // const invalidStudents = validatedStudents.filter(student => {
//     //   const hasRequiredFields = student.name && student.email && student.subjects.length > 0;
//     //   const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(student.email);
//     //   const validSubjects = student.subjects.every(subject => 
//     //     subject.name && 
//     //     !isNaN(subject.marks) && 
//     //     subject.marks >= 0 && 
//     //     subject.marks <= 40
//     //   );

//     //   return !hasRequiredFields || !validEmail || !validSubjects;
//     // });

//     // if (invalidStudents.length > 0) {
//     //   return res.status(400).json({
//     //     success: false,
//     //     error: 'Invalid student data found',
//     //     invalidEntries: invalidStudents
//     //   });
//     // }

//     res.json({
//       success: true,
//       data: validatedStudents
//     });
//   } catch (error) {
//     console.error('Error processing file:', error);
//     res.status(500).json({ 
//       success: false, 
//       error: error.message || 'Error processing Excel file'
//     });
//   }
// });

app.post('/upload', upload.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ 
        success: false, 
        error: 'No file uploaded' 
      });
    }

    const workbook = xlsx.read(req.file.buffer, { type: 'buffer' });
    const sheetName = workbook.SheetNames[0];
    const students = xlsx.utils.sheet_to_json(workbook.Sheets[sheetName]);

    // Validate and transform student data
    const validatedStudents = students.map(student => {
      // Get all subject-related fields
      const subjectFields = Object.keys(student)
        .filter(key => key.toLowerCase().includes('subjectname'));
      
      // Create an array to store subjects
      const subjects = [];
      
      // Iterate through subject fields to extract subject numbers
      subjectFields.forEach(field => {
        // Extract number from the field name
        const match = field.match(/\d+/);
        if (match) {
          const num = match[0];
          const subjectName = student[`subjectName${num}`] || '';
          const marks = student[`mark${num}`];
          const code = student[`subjectCode${num}`];
          const examDate = student[`subjectExamDate${num}`];

          // Only include subject if it has both a name and at least one other field
          if (subjectName && (marks || code || examDate)) {
            subjects.push({
              name: subjectName,
              marks: parseFloat(marks) || 0,
              code: code || 'N/A',
              examDate: examDate || null
            });
          }
        }
      });

      // Return transformed student object with all attributes
      return {
        name: student.Name || student.name,
        email: student.Email || student.email,
        rollNumber: student.RollNumber || student.rollNumber || 'N/A',
        collegeName: student.collegeName || student.CollegeName || 'N/A',
        programName: student.programName || student.ProgramName || 'N/A',
        examName: student.examName || student.ExamName || 'N/A',
        semester: student.semester || student.Semester || 'N/A',
        examMonth: student.examMonth || student.ExamMonth || 'N/A',
        examYear: student.examYear || student.ExamYear || 'N/A',
        departmentName: student.departmentName || student.DepartmentName || 'N/A',
        subjects
      };
    });

    res.json({
      success: true,
      data: validatedStudents
    });
  } catch (error) {
    console.error('Error processing file:', error);
    res.status(500).json({ 
      success: false, 
      error: error.message || 'Error processing Excel file'
    });
  }
});

// Send result email
app.post('/send-result', async (req, res) => {
  const { student, senderEmail, senderPassword } = req.body;

  try {
    const { success, error } = await getEmailTransporter(senderEmail, senderPassword);
    if (!success) {
      return res.status(400).json({ success: false, error });
    }

    // Calculate student performance metrics
    const totalMarks = student.subjects.reduce((sum, subject) => sum + parseFloat(subject.marks), 0);
    const averageMarks = (totalMarks / student.subjects.length).toFixed(2);
    const maxPossibleMarks = student.subjects.length * 100;
    const percentage = ((totalMarks / maxPossibleMarks) * 100).toFixed(2);

    // Generate email HTML
    const emailHtml = `
<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
<html xmlns="http://www.w3.org/1999/xhtml">
<head>
  <meta http-equiv="Content-Type" content="text/html; charset=UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0"/>
  <title>Exam Results</title>
</head>
<body style="margin: 0; padding: 0; font-family: Arial, sans-serif; background-color: #ffffff;">
  <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="background-color: #f5f5f5;">
    <tr>
      <td style="padding: 20px 0;">
        <!-- Container -->
        <table role="presentation" cellpadding="0" cellspacing="0" width="600" style="margin: 0 auto; background-color: #ffffff; border: 1px solid #dddddd;" align="center">
          <tr>
            <td style="padding: 20px;">
              <!-- Header Logos -->
              <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="margin-bottom: 20px;">
                <tr>
                  <td width="50%" style="text-align: left; padding-right: 10px;">
                    <img src="cid:spce_logo" alt="SPCE Logo" style="width: auto; height: 80px; display: inline-block;" />
                  </td>
                  <td width="50%" style="text-align: right; padding-left: 10px;">
                    <img src="cid:spu_logo" alt="SPU Logo" style="width: auto; height: 80px; display: inline-block;" />
                  </td>
                </tr>
              </table>

              <!-- Institution Header -->
              <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="margin-bottom: 20px;">
                <tr>
                  <td style="text-align: center; padding: 10px 0;">
                    <div style="font-size: 18px; font-weight: bold; color: #333; text-transform: uppercase; margin-bottom: 10px;">
                      ${student.collegeName}
                    </div>
                    <div style="font-size: 16px; font-weight: bold; color: #333; margin-bottom: 10px;">
                      ${student.programName} Semester-${student.semester}-${student.examName} Mark sheet ${student.examMonth}-${student.examYear}
                    </div>
                    <div style="font-size: 15px; color: #333;">
                      Department: ${student.departmentName}
                    </div>
                  </td>
                </tr>
              </table>

              <!-- Student Information -->
              <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border: 1px solid #000; margin-bottom: 20px;">
                <tr>
                  <td width="40%" style="padding: 10px; border-right: 1px solid #000;">
                    <strong>Roll No:</strong> ${student.rollNumber}
                  </td>
                  <td style="padding: 10px;">
                    <strong>Name:</strong> ${student.name}
                  </td>
                </tr>
              </table>

              <!-- Marks Table -->
              <div style="overflow-x: auto; margin-bottom: 20px;">
                <table role="presentation" cellpadding="0" cellspacing="0" style="width: 100%; min-width: 600px; border: 1px solid #000;">
                  <thead>
                    <tr style="background-color: #f2f2f2;">
                      <th style="padding: 12px; border: 1px solid #000; text-align: left; font-weight: bold;">Subject Code</th>
                      <th style="padding: 12px; border: 1px solid #000; text-align: left; font-weight: bold;">Mid-Exam Date</th>
                      <th style="padding: 12px; border: 1px solid #000; text-align: left; font-weight: bold;">Subject Name</th>
                      <th style="padding: 12px; border: 1px solid #000; text-align: center; font-weight: bold;">Marks (OutOf40)</th>
                      <th style="padding: 12px; border: 1px solid #000; text-align: center; font-weight: bold;">Result</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${student.subjects.map(subject => `
                      <tr>
                        <td style="padding: 12px; border: 1px solid #000;">${subject.code}</td>
                        <td style="padding: 12px; border: 1px solid #000;">${subject.examDate}</td>
                        <td style="padding: 12px; border: 1px solid #000;">${subject.name}</td>
                        <td style="padding: 12px; border: 1px solid #000; text-align: center;">${subject.marks}</td>
                        <td style="padding: 12px; border: 1px solid #000; text-align: center;">
                          ${parseFloat(subject.marks) >= 16 ? 'PASS' : 'FAIL'}
                        </td>
                      </tr>
                    `).join('')}
                  </tbody>
                </table>
              </div>

              <!-- Result Summary -->
              <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border: 1px solid #000; margin-bottom: 20px;">
                <tr>
                  <td width="150" style="padding: 8px; border: 1px solid #000;">
                    <strong>No.of Backlog:</strong>
                  </td>
                  <td style="padding: 8px; border: 1px solid #000;">
                    ${student.subjects.filter(s => parseFloat(s.marks) < 16).length}
                  </td>
                </tr>
                <tr>
                  <td style="padding: 8px; border: 1px solid #000;">
                    <strong>Result:</strong>
                  </td>
                  <td style="padding: 8px; border: 1px solid #000;">
                    ${student.subjects.every(s => parseFloat(s.marks) >= 16) ? 'PASS' : 'FAIL'}
                  </td>
                </tr>
                <tr>
                  <td style="padding: 8px; border: 1px solid #000;">
                    <strong>Percentage:</strong>
                  </td>
                  <td style="padding: 8px; border: 1px solid #000;">
                    ${((student.subjects.reduce((sum, s) => sum + parseFloat(s.marks), 0) / (student.subjects.length * 40)) * 100).toFixed(2)}%
                  </td>
                </tr>
              </table>

              <!-- Footer -->
              <table role="presentation" cellpadding="0" cellspacing="0" width="100%">
                <tr>
                  <td style="text-align: center; color: #666; font-size: 14px; padding: 10px;">
                    <p style="margin: 5px 0;">This is an automated email from Sankalchand Patel College of Engineering.</p>
                    <p style="margin: 5px 0;">For any queries, please contact the respective subject faculty.</p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
`;

// Email configuration with attachments
const emailOptions = {
  from: senderEmail,
  to: student.email,
  subject: `Exam Results for ${student.name}`,
  html: emailHtml,
  attachments: [
    {
      filename: 'SPCE_logo.png',
      path: './public/logo/SPCE_logo.png',
      cid: 'spce_logo' 
    },
    {
      filename: 'SPU_logo.png',
      path: './public/logo/SPU_logo.png',
      cid: 'spu_logo'
    }
  ]
};

    // Send email with retry logic
    await sendEmailWithRetry(emailOptions);
    
    res.json({ success: true });
  } catch (error) {
    console.error('Error sending result:', error);
    res.status(500).json({ 
      success: false, 
      error: error.message || 'Failed to send result email' 
    });
  }
});

// Error handling middleware
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({
    success: false,
    error: 'Internal server error'
  });
});

// Handle file size limits
app.use((error, req, res, next) => {
  if (error instanceof multer.MulterError) {
    if (error.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({
        success: false,
        error: 'File size is too large. Maximum size is 5MB'
      });
    }
  }
  next(error);
});

// Connection cleanup interval
setInterval(() => {
  if (emailTransporter && lastConnectionTime && 
      (Date.now() - lastConnectionTime >= CONNECTION_TIMEOUT)) {
    console.log('Cleaning up stale email connection');
    emailTransporter = null;
    lastConnectionTime = null;
  }
}, CONNECTION_TIMEOUT);

// Start server
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Server is running on http://localhost:${PORT}`);
});