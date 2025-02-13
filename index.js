// server-side code updates
const express = require('express');
const multer = require('multer');
const nodemailer = require('nodemailer');
const xlsx = require('xlsx');
require('dotenv').config();

const app = express();
const upload = multer({ storage: multer.memoryStorage() });

app.use(express.json());
app.use(express.static('public'));

let emailTransporter = null;

// async function setupTransporter(email, password) {
//   try {
//     const transporter = nodemailer.createTransport({
//       host: 'smtp.gmail.com',
//       port: 465,
//       secure: true,
//       auth: { user: email, pass: password },
//       tls: { rejectUnauthorized: true }
//     });

//     await transporter.verify();
//     emailConfig = { email, password };
//     return { success: true, transporter };
//   } catch (error) {
//     console.error('Email setup error:', error);
//     if (error.code === 'EAUTH') {
      
//       return {
//         success: false,
//         error: `
//                 Invalid Gmail credentials. Please check your email and App Password.
//                 To generate an App Password:
//                 1. Enable 2-Step Verification in your Google Account
//                 2. Go to Google Account → Security → App Passwords
//                 3. Generate a new App Password for Mail
//                 4. Use the 16-character password provided by Google
//                `
//       };
//     }
//     return { 
//       success: false, 
//       error: 'Failed to set up email configuration'
//     };
//   }
// }

// app.post('/validate-email-config', async (req, res) => {
//   const { email, password } = req.body;

//   if (!email.endsWith('@gmail.com')) {
//     return res.status(400).json({
//       success: false,
//       error: 'Only Gmail accounts are supported'
//     });
//   }
  
//   try {
//     const result = await setupTransporter(email, password);
//     res.json(result);
//   } catch (error) {
//     res.status(500).json({ 
//       success: false, 
//       error: 'Server error validating email'
//     });
//   }
// });

async function setupTransporter(email, password) {
  try {    
    emailTransporter = nodemailer.createTransport({
      host: 'smtp.gmail.com',
      port: 465,
      secure: true,
      auth: { user: email, pass: password },
      tls: { rejectUnauthorized: true }
    });

    await emailTransporter.verify();
    
    emailConfig = { email, password };
    return { success: true };
  } catch (error) {
    console.error('Detailed transporter setup error:', {
      message: error.message,
      stack: error.stack,
      code: error.code
    });

    emailTransporter = null; // Clear transporter on error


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

app.post('/validate-email-config', async (req, res) => {
  const { email, password } = req.body;

  if (!email.endsWith('@gmail.com')) {
    return res.status(400).json({
      success: false,
      error: 'Only Gmail accounts are supported'
    });
  }
  
  try {
    const result = await setupTransporter(email, password);
    // Send only the result object, which doesn't include the transporter
    res.json(result);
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

    // Validate student data
    const validatedStudents = students.map(student => ({
      name: student.Name,
      email: student.Email,
      subjects: Object.keys(student)
        .filter(key => key.toLowerCase().startsWith('subject'))
        .map(key => ({
          name: student[key],
          marks: student[`mark${key.replace(/[^0-9]/g, '')}`] || 
                 student[`Mark${key.replace(/[^0-9]/g, '')}`] || 0
        })),
      rollNumber: student.rollNumber || 'N/A'
    }));

    res.json(validatedStudents);
  } catch (error) {
    console.error('Error processing file:', error);
    res.status(500).json({ 
      success: false, 
      error: 'Error processing Excel file' 
    });
  }
});

let emailQueue = []; // Queue to store pending emails
let emailsSent = 0;
const MAX_EMAILS_PER_HOUR = 100;

async function processEmailQueue() {
  if (emailQueue.length === 0) return;

  if (emailsSent < MAX_EMAILS_PER_HOUR) {
    const { student, senderEmail, emailHtml } = emailQueue.shift();
    try {
      await emailTransporter.sendMail({
        from: senderEmail,
        to: student.email,
        subject: `Exam Results for ${student.name}`,
        html: emailHtml,
      });
      emailsSent++;
      console.log(`Email sent to ${student.email} (${emailsSent}/${MAX_EMAILS_PER_HOUR})`);
    } catch (error) {
      console.error(`Failed to send email to ${student.email}:`, error);
    }
  }

  if (emailsSent >= MAX_EMAILS_PER_HOUR) {
    console.log('Reached hourly email limit. Pausing...');
    setTimeout(() => {
      emailsSent = 0; // Reset the counter after 1 hour
      console.log('Reset hourly limit. Resuming email queue...');
      processEmailQueue();
    }, 60 * 60 * 1000); // Wait for 1 hour
  } else {
    process.nextTick(processEmailQueue);
  }
}

app.post('/send-result', async (req, res) => {
  const { student, senderEmail, senderPassword } = req.body;

  try {
    const { success, error } = await setupTransporter(senderEmail, senderPassword);
    if (!success) return res.status(400).json({ success: false, error });

    if (!emailTransporter) throw new Error('Email transporter not properly initialized');

    const totalMarks = student.subjects.reduce((sum, subject) => sum + parseFloat(subject.marks), 0);
    const averageMarks = (totalMarks / student.subjects.length).toFixed(2);
    const maxPossibleMarks = student.subjects.length * 100;
    const percentage = ((totalMarks / maxPossibleMarks) * 100).toFixed(2);

    const emailHtml = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #ddd; border-radius: 8px; box-shadow: 0 2px 4px rgba(0,0,0,0.1);">
        <h2 style="text-align: center; color: #4CAF50; margin-bottom: 20px;">Exam Result Card</h2>
        
        <div style="background-color: #f8f9fa; padding: 15px; border-radius: 6px; margin-bottom: 20px;">
          <h3 style="margin: 0; color: #333;">Student Information</h3>
          <p style="margin: 10px 0;"><strong>Name:</strong> ${student.name}</p>
          <p style="margin: 10px 0;"><strong>Roll Number:</strong> ${student.rollNumber}</p>
        </div>

        <table style="width: 100%; border-collapse: collapse; margin-bottom: 20px;">
          <thead>
            <tr style="background-color: #f2f2f2;">
              <th style="padding: 12px; border: 1px solid #ddd; text-align: left;">Subject</th>
              <th style="padding: 12px; border: 1px solid #ddd; text-align: center;">Marks</th>
            </tr>
          </thead>
          <tbody>
            ${student.subjects.map(subject => `
              <tr>
                <td style="padding: 12px; border: 1px solid #ddd;">${subject.name}</td>
                <td style="padding: 12px; border: 1px solid #ddd; text-align: center;">
                  <span style="color: ${parseFloat(subject.marks) >= 16 ? '#4CAF50' : '#f44336'}">
                    ${subject.marks}
                  </span>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>

        <div style="background-color: #f8f9fa; padding: 15px; border-radius: 6px;">
          <h3 style="margin: 0 0 15px 0; color: #333;">Result Summary</h3>
          <p style="margin: 5px 0;"><strong>Total Marks:</strong> ${totalMarks}/${maxPossibleMarks}</p>
          <p style="margin: 5px 0;"><strong>Average Marks:</strong> ${averageMarks}</p>
          <p style="margin: 5px 0;"><strong>Percentage:</strong> ${percentage}%</p>
          <p style="margin: 5px 0;"><strong>Overall Status:</strong> 
            <span style="color: ${parseFloat(percentage) >= 33 ? '#4CAF50' : '#f44336'}; font-weight: bold;">
              ${parseFloat(percentage) >= 33 ? 'PASS' : 'FAIL'}
            </span>
          </p>
        </div>

        <div style="margin-top: 20px; padding-top: 20px; border-top: 1px solid #ddd; text-align: center; color: #666;">
          <p style="margin: 5px 0; font-size: 0.9em;">This is an automated email. Please do not reply.</p>
          <p style="margin: 5px 0; font-size: 0.9em;">If you have any questions, please contact your institution.</p>
        </div>
      </div>
    `;

    // Add to queue
    emailQueue.push({ student, senderEmail, emailHtml });

    // Process queue
    processEmailQueue();

    res.json({ success: true });
  } catch (error) {
    console.error('Error sending result:', error);
    res.status(500).json({ success: false, error: error.message || 'Failed to send result email' });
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

// Start server
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Server is running on http://localhost:${PORT}`);
});

// const emailHtml = `
//       <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #ddd; border-radius: 8px; box-shadow: 0 2px 4px rgba(0,0,0,0.1);">
//         <h2 style="text-align: center; color: #4CAF50; margin-bottom: 20px;">Exam Result Card</h2>
        
//         <div style="background-color: #f8f9fa; padding: 15px; border-radius: 6px; margin-bottom: 20px;">
//           <h3 style="margin: 0; color: #333;">Student Information</h3>
//           <p style="margin: 10px 0;"><strong>Name:</strong> ${student.name}</p>
//           <p style="margin: 10px 0;"><strong>Roll Number:</strong> ${student.rollNumber}</p>
//         </div>

//         <table style="width: 100%; border-collapse: collapse; margin-bottom: 20px;">
//           <thead>
//             <tr style="background-color: #f2f2f2;">
//               <th style="padding: 12px; border: 1px solid #ddd; text-align: left;">Subject</th>
//               <th style="padding: 12px; border: 1px solid #ddd; text-align: center;">Marks</th>
//             </tr>
//           </thead>
//           <tbody>
//             ${student.subjects.map(subject => `
//               <tr>
//                 <td style="padding: 12px; border: 1px solid #ddd;">${subject.name}</td>
//                 <td style="padding: 12px; border: 1px solid #ddd; text-align: center;">
//                   <span style="color: ${parseFloat(subject.marks) >= 16 ? '#4CAF50' : '#f44336'}">
//                     ${subject.marks}
//                   </span>
//                 </td>
//               </tr>
//             `).join('')}
//           </tbody>
//         </table>

//         <div style="background-color: #f8f9fa; padding: 15px; border-radius: 6px;">
//           <h3 style="margin: 0 0 15px 0; color: #333;">Result Summary</h3>
//           <p style="margin: 5px 0;"><strong>Total Marks:</strong> ${totalMarks}/${maxPossibleMarks}</p>
//           <p style="margin: 5px 0;"><strong>Average Marks:</strong> ${averageMarks}</p>
//           <p style="margin: 5px 0;"><strong>Percentage:</strong> ${percentage}%</p>
//           <p style="margin: 5px 0;"><strong>Overall Status:</strong> 
//             <span style="color: ${parseFloat(percentage) >= 33 ? '#4CAF50' : '#f44336'}; font-weight: bold;">
//               ${parseFloat(percentage) >= 33 ? 'PASS' : 'FAIL'}
//             </span>
//           </p>
//         </div>

//         <div style="margin-top: 20px; padding-top: 20px; border-top: 1px solid #ddd; text-align: center; color: #666;">
//           <p style="margin: 5px 0; font-size: 0.9em;">This is an automated email. Please do not reply.</p>
//           <p style="margin: 5px 0; font-size: 0.9em;">If you have any questions, please contact your institution.</p>
//         </div>
//       </div>
//     `;