// const express = require('express');
// const multer = require('multer');
// const nodemailer = require('nodemailer');
// const xlsx = require('xlsx');
// require('dotenv').config();

// const app = express();
// const upload = multer({ storage: multer.memoryStorage() });

// // Add middleware to parse JSON and serve static files
// app.use(express.json());
// app.use(express.static('public'));

// // Store email configuration in memory (in production, use a proper database)
// let emailConfig = null;
// let transporter = null;

// // Serve the main HTML file
// app.get('/', (req, res) => {
//   res.sendFile(path.join(__dirname, 'public', 'index.html'));
// });

// // Function to generate a dynamic result table
// function generateResultTable(student) {
//   const totalSubjects = Object.keys(student).filter(key => key.toLowerCase().startsWith('subject')).length;
//   const totalMarks = Object.keys(student)
//     .filter(key => key.toLowerCase().startsWith('mark'))
//     .reduce((sum, key) => sum + parseInt(student[key] || 0), 0);
//   const averageMarks = (totalMarks / totalSubjects).toFixed(2);

//   let resultTable = `
//     <div style="font-family: Arial, sans-serif; margin: 0 auto; padding: 10px; border: 1px solid #ddd; border-radius: 8px; box-shadow: 0 2px 4px rgba(0,0,0,0.1);">
//       <h2 style="text-align: center; color: #4CAF50;">Exam Result Announcement</h2>
//       <p style="font-size: 16px;">Hello <strong>${student.Name}</strong>,</p>
//       <p>We are pleased to announce your results for the recent examination. Below are the details:</p>

//       <table style="border-collapse: collapse; width: 100%; margin-top: 20px;">
//         <thead>
//           <tr style="background-color: #f2f2f2;">
//             <th style="border: 1px solid #ddd; padding: 8px; text-align: left;">Subject</th>
//             <th style="border: 1px solid #ddd; padding: 8px; text-align: left;">Marks</th>
//           </tr>
//         </thead>
//         <tbody>
//   `;

//   for (const key in student) {
//     if (key.toLowerCase().startsWith('subject')) {
//       const subject = student[key];
//       const marksKey = `mark${key.replace(/[^0-9]/g, '')}`;
//       const marks = student[marksKey] || student[`Mark${key.replace(/[^0-9]/g, '')}`];
//       if (subject && marks !== undefined) {
//         resultTable += `
//           <tr>
//             <td style="border: 1px solid #ddd; padding: 8px;">${subject}</td>
//             <td style="border: 1px solid #ddd; padding: 8px;">${marks}</td>
//           </tr>
//         `;
//       }
//     }
//   }

//   resultTable += `
//         </tbody>
//       </table>
//       <p style="margin-top: 20px; font-size: 16px;"><strong>Status:</strong> ${student.Status || 'N/A'}</p>
//       <p><strong>Total Subjects:</strong> ${totalSubjects}</p>
//       <p><strong>Total Marks:</strong> ${totalMarks}</p>
//       <p><strong>Average Marks:</strong> ${averageMarks}</p>

//       <p style="margin-top: 20px;">Best regards,<br>Chaudhary Deep</p>
//     </div>
//   `;
  
//   return resultTable;
// }
// // Validate and set up email transporter
// async function setupTransporter(email, password) {
//   try {
//     const tempTransporter = nodemailer.createTransport({
//       host: 'smtp.gmail.com',
//       port: 465,
//       secure: true,
//       auth: {
//         user: email,
//         pass: password // This should be an App Password, not regular password
//       },
//       tls: {
//         rejectUnauthorized: true
//       }
//     });
    
//     // Verify the connection
//     await tempTransporter.verify();
//     transporter = tempTransporter;
//     emailConfig = { email, password };
//     return {
//       success: true
//     };
//   } catch (error) {
//     console.error('Email setup error:', error);
    
//     // Handle specific Gmail authentication errors
//     if (error.code === 'EAUTH') {
//       return {
//         success: false,
//         error: 'Gmail authentication failed. Please make sure you are using an App Password, not your regular password.',
//         details: `
//           To generate an App Password:
//           1. Enable 2-Step Verification in your Google Account
//           2. Go to Google Account → Security → App Passwords
//           3. Generate a new App Password for Mail
//           4. Use the 16-character password provided by Google
//         `
//       };
//     }
    
//     return {
//       success: false,
//       error: 'Failed to set up email configuration',
//       details: error.message
//     };
//   }
// }

// app.post('/validate-email-config', async (req, res) => {
//   const { email, password } = req.body;

//   if (!email.endsWith('@gmail.com')) {
//     return res.status(400).json({
//       success: false,
//       error: 'Only Gmail accounts are supported',
//       details: 'Please use a Gmail account with an App Password'
//     });
//   }
  
//   try {
//     const result = await setupTransporter(email, password);
//     if (result.success) {
//       res.json({ success: true });
//     } else {
//       res.status(400).json(result);
//     }
//   } catch (error) {
//     res.status(500).json({ 
//       success: false, 
//       error: 'Server error validating email' ,
//       details: error.message
//     });
//   }
// });


// app.post('/upload-file', upload.single('file'), async (req, res) => {
//   if (!emailConfig || !transporter) {
//     return res.status(400).json({ 
//       success: false, 
//       error: 'Please configure email first' 
//     });
//   }

//   const results = [];
  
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

//     // Send initial response with total count
//     res.json({ 
//       success: true, 
//       total: students.length 
//     });

//     // Process emails sequentially
//     for (const student of students) {
//       try {
//         const resultTable = generateResultTable(student);
//         await transporter.sendMail({
//           from: emailConfig.email,
//           to: student.Email,
//           subject: `Exam Result for ${student.Name}`,
//           html: resultTable
//         });
        
//         results.push({
//           name: student.Name,
//           email: student.Email,
//           status: 'sent'
//         });
//       } catch (error) {
//         results.push({
//           name: student.Name,
//           email: student.Email,
//           status: 'failed',
//           error: error.message
//         });
//       }
//     }

//     return results;
//   } catch (error) {
//     console.error('Error processing file:', error);
//     return res.status(500).json({ 
//       success: false, 
//       error: 'Internal server error' 
//     });
//   }
// });

// app.listen(3000, () => {
//   console.log('Server is running on http://localhost:3000');
// });

const express = require('express');
const multer = require('multer');
const nodemailer = require('nodemailer');
const xlsx = require('xlsx');
require('dotenv').config();

const app = express();
const upload = multer({ storage: multer.memoryStorage() });

app.use(express.json());
app.use(express.static('public'));

let emailConfig = null;
let transporter = null;

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

function generateResultTable(student) {
  const totalSubjects = Object.keys(student).filter(key => key.toLowerCase().startsWith('subject')).length;
  const totalMarks = Object.keys(student)
    .filter(key => key.toLowerCase().startsWith('mark'))
    .reduce((sum, key) => sum + parseInt(student[key] || 0), 0);
  const averageMarks = (totalMarks / totalSubjects).toFixed(2);

  let resultTable = `
    <div style="font-family: Arial, sans-serif; margin: 0 auto; padding: 10px; border: 1px solid #ddd; border-radius: 8px; box-shadow: 0 2px 4px rgba(0,0,0,0.1);">
      <h2 style="text-align: center; color: #4CAF50;">Exam Result Announcement</h2>
      <p style="font-size: 16px;">Hello <strong>${student.Name}</strong>,</p>
      <p>We are pleased to announce your results for the recent examination. Below are the details:</p>
      <table style="border-collapse: collapse; width: 100%; margin-top: 20px;">
        <thead>
          <tr style="background-color: #f2f2f2;">
            <th style="border: 1px solid #ddd; padding: 8px; text-align: left;">Subject</th>
            <th style="border: 1px solid #ddd; padding: 8px; text-align: left;">Marks</th>
          </tr>
        </thead>
        <tbody>
  `;

  for (const key in student) {
    if (key.toLowerCase().startsWith('subject')) {
      const subject = student[key];
      const marksKey = `mark${key.replace(/[^0-9]/g, '')}`;
      const marks = student[marksKey] || student[`Mark${key.replace(/[^0-9]/g, '')}`];
      if (subject && marks !== undefined) {
        resultTable += `
          <tr>
            <td style="border: 1px solid #ddd; padding: 8px;">${subject}</td>
            <td style="border: 1px solid #ddd; padding: 8px;">${marks}</td>
          </tr>
        `;
      }
    }
  }

  resultTable += `
        </tbody>
      </table>
      <p style="margin-top: 20px; font-size: 16px;"><strong>Status:</strong> ${student.Status || 'N/A'}</p>
      <p><strong>Total Subjects:</strong> ${totalSubjects}</p>
      <p><strong>Total Marks:</strong> ${totalMarks}</p>
      <p><strong>Average Marks:</strong> ${averageMarks}</p>
      <p style="margin-top: 20px;">Best regards,<br>Chaudhary Deep</p>
    </div>
  `;
  
  return resultTable;
}

async function setupTransporter(email, password) {
  try {
    const tempTransporter = nodemailer.createTransport({
      host: 'smtp.gmail.com',
      port: 465,
      secure: true,
      auth: {
        user: email,
        pass: password
      },
      tls: {
        rejectUnauthorized: true
      }
    });
    
    await tempTransporter.verify();
    transporter = tempTransporter;
    emailConfig = { email, password };
    return { success: true };
  } catch (error) {
    console.error('Email setup error:', error);
    if (error.code === 'EAUTH') {
      return {
        success: false,
        error: 'Gmail authentication failed. Please use an App Password.',
        details: `
          To generate an App Password:
          1. Enable 2-Step Verification in your Google Account
          2. Go to Google Account → Security → App Passwords
          3. Generate a new App Password for Mail
          4. Use the 16-character password provided by Google
        `
      };
    }
    return { success: false, error: 'Failed to set up email configuration', details: error.message };
  }
}

app.post('/validate-email-config', async (req, res) => {
  const { email, password } = req.body;

  if (!email.endsWith('@gmail.com')) {
    return res.status(400).json({
      success: false,
      error: 'Only Gmail accounts are supported',
      details: 'Please use a Gmail account with an App Password'
    });
  }
  
  try {
    const result = await setupTransporter(email, password);
    if (result.success) {
      res.json({ success: true });
    } else {
      res.status(400).json(result);
    }
  } catch (error) {
    res.status(500).json({ 
      success: false, 
      error: 'Server error validating email' ,
      details: error.message
    });
  }
});

app.post('/upload', upload.single('file'), async (req, res) => {
  if (!emailConfig || !transporter) {
    console.error('Email configuration not found');
    return res.status(400).json({ success: false, error: 'Please configure email first' });
  }

  const results = new Set();
  
  try {
    if (!req.file) {
      console.error('No file uploaded');
      return res.status(400).json({ success: false, error: 'No file uploaded' });
    }

    const workbook = xlsx.read(req.file.buffer, { type: 'buffer' });
    const sheetName = workbook.SheetNames[0];
    const students = xlsx.utils.sheet_to_json(workbook.Sheets[sheetName]);

    for (const student of students) {
      if (!results.has(student.Email)) {
        try {
          const resultTable = generateResultTable(student);
          await transporter.sendMail({
            from: emailConfig.email,
            to: student.Email,
            subject: `Exam Result for ${student.Name}`,
            html: resultTable
          });
          
          results.add(JSON.stringify({
            name: student.Name,
            email: student.Email,
            status: 'sent'
          }));
        } catch (error) {
          results.add(JSON.stringify({
            name: student.Name,
            email: student.Email,
            status: 'failed',
            error: error.message
          }));
        }
      }
    }

    const resultsArray = Array.from(results).map(item => JSON.parse(item));
    console.log("resultsArray", resultsArray);
    return res.json(resultsArray);  // Convert Set to array and send it
  } catch (error) {
    console.error('Error processing file:', error);
    return res.status(500).json({ success: false, error: 'Internal server error' });
  }
});


app.listen(3000, () => {
  console.log('Server is running on http://localhost:3000');
});