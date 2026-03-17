const express = require("express")
require("dotenv").config()

const mongoose = require("mongoose")
const cors = require("cors")
const bcrypt = require("bcryptjs")
const jwt = require("jsonwebtoken")
const QRCode = require("qrcode")

const Doctor = require("./models/Doctor")
const Patient = require("./models/Patient")

const auth = require("./middleware/auth")

const predictWaitTime = require("./services/aiPrediction")
const sendSMS = require("./services/smsService")

const app = express()

// Middleware
app.use(cors())
app.use(express.json())

// MongoDB Connection
mongoose.connect(process.env.MONGO_URL)
.then(()=>console.log("MongoDB Connected"))
.catch(err=>console.log(err))

let tokenCounter = 1

// ==============================
// Create Doctor (only once)
// ==============================

app.post("/doctor/register", async (req,res)=>{

 try{

 const {email,password,department} = req.body

 const hash = await bcrypt.hash(password,10)

 const doctor = new Doctor({
  email,
  password:hash,
  department
 })

 await doctor.save()

 res.json({msg:"Doctor created successfully"})

 }catch(err){

 res.status(500).json({error:err.message})

 }

})

// ==============================
// Doctor Login
// ==============================

app.post("/login", async(req,res)=>{

 try{

 const {email,password} = req.body

 const doctor = await Doctor.findOne({email})

 if(!doctor)
  return res.status(401).json({msg:"Unauthorized doctor"})

 const match = await bcrypt.compare(password,doctor.password)

 if(!match)
  return res.status(401).json({msg:"Wrong password"})

 const token = jwt.sign(
  {id:doctor._id},
  process.env.JWT_SECRET,
  {expiresIn:"8h"}
 )

 res.json({token})

 }catch(err){

 res.status(500).json({error:err.message})

 }

})

// ==============================
// Register Patient
// ==============================

app.post("/register", auth, async(req,res)=>{

 try{

 const {name,phone,department} = req.body

 const token = tokenCounter++

 const patient = new Patient({
  name,
  phone,
  department,
  token
 })

 await patient.save()

 const qr = await QRCode.toDataURL(`TOKEN-${token}`)

 // Send SMS
 sendSMS(phone,`Your token number is ${token}`)

 res.json({
  patient,
  token,
  qr
 })

 }catch(err){

 res.status(500).json({error:err.message})

 }

})

// ==============================
// Queue List
// ==============================

app.get("/queue", async(req,res)=>{

 try{

 const patients = await Patient
 .find({status:"waiting"})
 .sort({token:1})

 const waitTime = predictWaitTime(patients.length)

 res.json({
  queue:patients,
  predicted_wait_time:waitTime
 })

 }catch(err){

 res.status(500).json({error:err.message})

 }

})

// ==============================
// Call Next Patient
// ==============================

app.post("/next", auth, async(req,res)=>{

 try{

 const patient = await Patient
 .findOne({status:"waiting"})
 .sort({token:1})

 if(!patient)
  return res.json({msg:"No patients waiting"})

 patient.status = "called"

 await patient.save()

 // SMS notification
 sendSMS(
  patient.phone,
  `Token ${patient.token} please go to doctor room`
 )

 res.json(patient)

 }catch(err){

 res.status(500).json({error:err.message})

 }

})

// ==============================
// Start Server
// ==============================

app.listen(5000, ()=>{
 console.log("Server running on port 5000")
})