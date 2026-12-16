'use strict';

const CERTIFICATES = [
  {
    "id": "DSS-WEB-2026-0101",
    "name": "Muhammad Yaseen Khan",
    "email": "yaseenkhan4407@icloud.com",
    "event": "Unlock the Power of Data Science: From Data to Decisions",
    "speaker": "Danial Amin",
    "date": "Dec 16, 2026",
    "issuedBy": "Hussain Ahmed Durrani (DSC President) & Hamza Rehman (DSC Vice President)",
    "file": "/assets/certificates/DSS-WEB-2026-0101.png",
    "pdf": "/assets/certificates/DSS-WEB-2026-0101.pdf"
  },
  {
    "id": "DSS-WEB-2026-0102",
    "name": "Muhammad Muddassir Hussain",
    "email": "mudasir.25022004@gmail.com",
    "event": "Unlock the Power of Data Science: From Data to Decisions",
    "speaker": "Danial Amin",
    "date": "Dec 16, 2026",
    "issuedBy": "Hussain Ahmed Durrani (DSC President) & Hamza Rehman (DSC Vice President)",
    "file": "/assets/certificates/DSS-WEB-2026-0102.png",
    "pdf": "/assets/certificates/DSS-WEB-2026-0102.pdf"
  },
  {
    "id": "DSS-WEB-2026-0103",
    "name": "Memoona Nawaz",
    "email": "nawazmemoona529@gmail.com",
    "event": "Unlock the Power of Data Science: From Data to Decisions",
    "speaker": "Danial Amin",
    "date": "Dec 16, 2026",
    "issuedBy": "Hussain Ahmed Durrani (DSC President) & Hamza Rehman (DSC Vice President)",
    "file": "/assets/certificates/DSS-WEB-2026-0103.png",
    "pdf": "/assets/certificates/DSS-WEB-2026-0103.pdf"
  },
  {
    "id": "DSS-WEB-2026-0104",
    "name": "Abdullah Azeem",
    "email": "b26f0550ds012@paf-iast.edu.pk",
    "event": "Unlock the Power of Data Science: From Data to Decisions",
    "speaker": "Danial Amin",
    "date": "Dec 16, 2026",
    "issuedBy": "Hussain Ahmed Durrani (DSC President) & Hamza Rehman (DSC Vice President)",
    "file": "/assets/certificates/DSS-WEB-2026-0104.png",
    "pdf": "/assets/certificates/DSS-WEB-2026-0104.pdf"
  },
  {
    "id": "DSS-WEB-2026-0105",
    "name": "Sana Ameen",
    "email": "sanaameen152@gmail.com",
    "event": "Unlock the Power of Data Science: From Data to Decisions",
    "speaker": "Danial Amin",
    "date": "Dec 16, 2026",
    "issuedBy": "Hussain Ahmed Durrani (DSC President) & Hamza Rehman (DSC Vice President)",
    "file": "/assets/certificates/DSS-WEB-2026-0105.png",
    "pdf": "/assets/certificates/DSS-WEB-2026-0105.pdf"
  },
  {
    "id": "DSS-WEB-2026-0106",
    "name": "Saeedul Haq",
    "email": "saeedulhaqkh10@gmail.com",
    "event": "Unlock the Power of Data Science: From Data to Decisions",
    "speaker": "Danial Amin",
    "date": "Dec 16, 2026",
    "issuedBy": "Hussain Ahmed Durrani (DSC President) & Hamza Rehman (DSC Vice President)",
    "file": "/assets/certificates/DSS-WEB-2026-0106.png",
    "pdf": "/assets/certificates/DSS-WEB-2026-0106.pdf"
  },
  {
    "id": "DSS-WEB-2026-0107",
    "name": "Muhammad Arsalan",
    "email": "zarsalankhan583@gmail.com",
    "event": "Unlock the Power of Data Science: From Data to Decisions",
    "speaker": "Danial Amin",
    "date": "Dec 16, 2026",
    "issuedBy": "Hussain Ahmed Durrani (DSC President) & Hamza Rehman (DSC Vice President)",
    "file": "/assets/certificates/DSS-WEB-2026-0107.png",
    "pdf": "/assets/certificates/DSS-WEB-2026-0107.pdf"
  },
  {
    "id": "DSS-WEB-2026-0108",
    "name": "Wajiha Ali",
    "email": "wajiha6814@gmail.com",
    "event": "Unlock the Power of Data Science: From Data to Decisions",
    "speaker": "Danial Amin",
    "date": "Dec 16, 2026",
    "issuedBy": "Hussain Ahmed Durrani (DSC President) & Hamza Rehman (DSC Vice President)",
    "file": "/assets/certificates/DSS-WEB-2026-0108.png",
    "pdf": "/assets/certificates/DSS-WEB-2026-0108.pdf"
  },
  {
    "id": "DSS-WEB-2026-0109",
    "name": "Sameer Ahmed",
    "email": "rajasameerahmed10@gmail.com",
    "event": "Unlock the Power of Data Science: From Data to Decisions",
    "speaker": "Danial Amin",
    "date": "Dec 16, 2026",
    "issuedBy": "Hussain Ahmed Durrani (DSC President) & Hamza Rehman (DSC Vice President)",
    "file": "/assets/certificates/DSS-WEB-2026-0109.png",
    "pdf": "/assets/certificates/DSS-WEB-2026-0109.pdf"
  },
  {
    "id": "DSS-WEB-2026-0110",
    "name": "Allahyar Jadoon",
    "email": "allahyarjadoon935@gmail.com",
    "event": "Unlock the Power of Data Science: From Data to Decisions",
    "speaker": "Danial Amin",
    "date": "Dec 16, 2026",
    "issuedBy": "Hussain Ahmed Durrani (DSC President) & Hamza Rehman (DSC Vice President)",
    "file": "/assets/certificates/DSS-WEB-2026-0110.png",
    "pdf": "/assets/certificates/DSS-WEB-2026-0110.pdf"
  },
  {
    "id": "DSS-WEB-2026-0111",
    "name": "Sadia Bibi",
    "email": "sadiabcs28@gmail.com",
    "event": "Unlock the Power of Data Science: From Data to Decisions",
    "speaker": "Danial Amin",
    "date": "Dec 16, 2026",
    "issuedBy": "Hussain Ahmed Durrani (DSC President) & Hamza Rehman (DSC Vice President)",
    "file": "/assets/certificates/DSS-WEB-2026-0111.png",
    "pdf": "/assets/certificates/DSS-WEB-2026-0111.pdf"
  },
  {
    "id": "DSS-WEB-2026-0112",
    "name": "Romaisa Alam",
    "email": "romaisaalam715@gmail.com",
    "event": "Unlock the Power of Data Science: From Data to Decisions",
    "speaker": "Danial Amin",
    "date": "Dec 16, 2026",
    "issuedBy": "Hussain Ahmed Durrani (DSC President) & Hamza Rehman (DSC Vice President)",
    "file": "/assets/certificates/DSS-WEB-2026-0112.png",
    "pdf": "/assets/certificates/DSS-WEB-2026-0112.pdf"
  },
  {
    "id": "DSS-WEB-2026-0113",
    "name": "Farhan Ali",
    "email": "farhanali100042@gmail.com",
    "event": "Unlock the Power of Data Science: From Data to Decisions",
    "speaker": "Danial Amin",
    "date": "Dec 16, 2026",
    "issuedBy": "Hussain Ahmed Durrani (DSC President) & Hamza Rehman (DSC Vice President)",
    "file": "/assets/certificates/DSS-WEB-2026-0113.png",
    "pdf": "/assets/certificates/DSS-WEB-2026-0113.pdf"
  },
  {
    "id": "DSS-WEB-2026-0114",
    "name": "Hazrat Khalil Zaheen",
    "email": "zaheen1090@gmail.com",
    "event": "Unlock the Power of Data Science: From Data to Decisions",
    "speaker": "Danial Amin",
    "date": "Dec 16, 2026",
    "issuedBy": "Hussain Ahmed Durrani (DSC President) & Hamza Rehman (DSC Vice President)",
    "file": "/assets/certificates/DSS-WEB-2026-0114.png",
    "pdf": "/assets/certificates/DSS-WEB-2026-0114.pdf"
  },
  {
    "id": "DSS-WEB-2026-0115",
    "name": "Zubair Amin",
    "email": "zubairamin89809@gmail.com",
    "event": "Unlock the Power of Data Science: From Data to Decisions",
    "speaker": "Danial Amin",
    "date": "Dec 16, 2026",
    "issuedBy": "Hussain Ahmed Durrani (DSC President) & Hamza Rehman (DSC Vice President)",
    "file": "/assets/certificates/DSS-WEB-2026-0115.png",
    "pdf": "/assets/certificates/DSS-WEB-2026-0115.pdf"
  },
  {
    "id": "DSS-WEB-2026-0116",
    "name": "Nooresh Hamid",
    "email": "maddikhani123456789@gmail.com",
    "event": "Unlock the Power of Data Science: From Data to Decisions",
    "speaker": "Danial Amin",
    "date": "Dec 16, 2026",
    "issuedBy": "Hussain Ahmed Durrani (DSC President) & Hamza Rehman (DSC Vice President)",
    "file": "/assets/certificates/DSS-WEB-2026-0116.png",
    "pdf": "/assets/certificates/DSS-WEB-2026-0116.pdf"
  },
  {
    "id": "DSS-WEB-2026-0117",
    "name": "Muhammad Shahzaib",
    "email": "shahzaibnadeem8822@gmail.com",
    "event": "Unlock the Power of Data Science: From Data to Decisions",
    "speaker": "Danial Amin",
    "date": "Dec 16, 2026",
    "issuedBy": "Hussain Ahmed Durrani (DSC President) & Hamza Rehman (DSC Vice President)",
    "file": "/assets/certificates/DSS-WEB-2026-0117.png",
    "pdf": "/assets/certificates/DSS-WEB-2026-0117.pdf"
  },
  {
    "id": "DSS-WEB-2026-0118",
    "name": "Haram Waqas",
    "email": "haramwaqas303@gmail.com",
    "event": "Unlock the Power of Data Science: From Data to Decisions",
    "speaker": "Danial Amin",
    "date": "Dec 16, 2026",
    "issuedBy": "Hussain Ahmed Durrani (DSC President) & Hamza Rehman (DSC Vice President)",
    "file": "/assets/certificates/DSS-WEB-2026-0118.png",
    "pdf": "/assets/certificates/DSS-WEB-2026-0118.pdf"
  },
  {
    "id": "DSS-WEB-2026-0119",
    "name": "Syed Abdul Haseeb",
    "email": "abhaseeb2032@gmail.com",
    "event": "Unlock the Power of Data Science: From Data to Decisions",
    "speaker": "Danial Amin",
    "date": "Dec 16, 2026",
    "issuedBy": "Hussain Ahmed Durrani (DSC President) & Hamza Rehman (DSC Vice President)",
    "file": "/assets/certificates/DSS-WEB-2026-0119.png",
    "pdf": "/assets/certificates/DSS-WEB-2026-0119.pdf"
  },
  {
    "id": "DSS-WEB-2026-0120",
    "name": "Muhammad Arbaz",
    "email": "muhammadarbaz138283@gmail.com",
    "event": "Unlock the Power of Data Science: From Data to Decisions",
    "speaker": "Danial Amin",
    "date": "Dec 16, 2026",
    "issuedBy": "Hussain Ahmed Durrani (DSC President) & Hamza Rehman (DSC Vice President)",
    "file": "/assets/certificates/DSS-WEB-2026-0120.png",
    "pdf": "/assets/certificates/DSS-WEB-2026-0120.pdf"
  },
  {
    "id": "DSS-WEB-2026-0121",
    "name": "Anam Jafar",
    "email": "jafarasma82@gmail.com",
    "event": "Unlock the Power of Data Science: From Data to Decisions",
    "speaker": "Danial Amin",
    "date": "Dec 16, 2026",
    "issuedBy": "Hussain Ahmed Durrani (DSC President) & Hamza Rehman (DSC Vice President)",
    "file": "/assets/certificates/DSS-WEB-2026-0121.png",
    "pdf": "/assets/certificates/DSS-WEB-2026-0121.pdf"
  },
  {
    "id": "DSS-WEB-2026-0122",
    "name": "Mukesh Kumar",
    "email": "mukeshkolhi413@gmail.com",
    "event": "Unlock the Power of Data Science: From Data to Decisions",
    "speaker": "Danial Amin",
    "date": "Dec 16, 2026",
    "issuedBy": "Hussain Ahmed Durrani (DSC President) & Hamza Rehman (DSC Vice President)",
    "file": "/assets/certificates/DSS-WEB-2026-0122.png",
    "pdf": "/assets/certificates/DSS-WEB-2026-0122.pdf"
  },
  {
    "id": "DSS-WEB-2026-0123",
    "name": "Moquaddas Noor",
    "email": "ra7421551@gmail.com",
    "event": "Unlock the Power of Data Science: From Data to Decisions",
    "speaker": "Danial Amin",
    "date": "Dec 16, 2026",
    "issuedBy": "Hussain Ahmed Durrani (DSC President) & Hamza Rehman (DSC Vice President)",
    "file": "/assets/certificates/DSS-WEB-2026-0123.png",
    "pdf": "/assets/certificates/DSS-WEB-2026-0123.pdf"
  },
  {
    "id": "DSS-WEB-2026-0124",
    "name": "Ubaid Ullah Khan",
    "email": "",
    "event": "Unlock the Power of Data Science: From Data to Decisions",
    "speaker": "Danial Amin",
    "date": "Dec 16, 2026",
    "issuedBy": "Hussain Ahmed Durrani (DSC President) & Hamza Rehman (DSC Vice President)",
    "file": "/assets/certificates/DSS-WEB-2026-0124.png",
    "pdf": "/assets/certificates/DSS-WEB-2026-0124.pdf"
  },
  {
    "id": "DSS-WEB-2026-0125",
    "name": "Muhammed Abdullah Khan",
    "email": "",
    "event": "Unlock the Power of Data Science: From Data to Decisions",
    "speaker": "Danial Amin",
    "date": "Dec 16, 2026",
    "issuedBy": "Hussain Ahmed Durrani (DSC President) & Hamza Rehman (DSC Vice President)",
    "file": "/assets/certificates/DSS-WEB-2026-0125.png",
    "pdf": "/assets/certificates/DSS-WEB-2026-0125.pdf"
  },
  {
    "id": "DSS-WEB-2026-0126",
    "name": "Noormah Shabbir",
    "email": "",
    "event": "Unlock the Power of Data Science: From Data to Decisions",
    "speaker": "Danial Amin",
    "date": "Dec 16, 2026",
    "issuedBy": "Hussain Ahmed Durrani (DSC President) & Hamza Rehman (DSC Vice President)",
    "file": "/assets/certificates/DSS-WEB-2026-0126.png",
    "pdf": "/assets/certificates/DSS-WEB-2026-0126.pdf"
  },
  {
    "id": "DSS-SPK-2026-0001",
    "name": "Danial Amin",
    "email": "",
    "event": "Unlock the Power of Data Science: From Data to Decisions (Guest Speaker)",
    "speaker": "Danial Amin",
    "date": "Dec 16, 2026",
    "issuedBy": "Hussain Ahmed Durrani (DSC President) & Hamza Rehman (DSC Vice President)",
    "file": "/assets/certificates/DSS-SPK-2026-0001.png",
    "pdf": "/assets/certificates/DSS-SPK-2026-0001.pdf"
  },
  {
    "id": "DSS-WEB-2026-0127",
    "name": "Sana Safdar",
    "email": "sanasafdar090@gmail.com",
    "event": "Unlock the Power of Data Science: From Data to Decisions",
    "speaker": "Danial Amin",
    "date": "Dec 16, 2026",
    "issuedBy": "Hussain Ahmed Durrani (DSC President) & Hamza Rehman (DSC Vice President)",
    "file": "/assets/certificates/DSS-WEB-2026-0127.png",
    "pdf": "/assets/certificates/DSS-WEB-2026-0127.pdf"
  }
];

function findCertificate(rawQuery, extraList = []) {
  const q = String(rawQuery || '').trim().toLowerCase();
  if (!q) return null;
  const allCerts = [...(Array.isArray(extraList) ? extraList : []), ...CERTIFICATES];
  const match = allCerts.find(
    (c) =>
      (c.id && String(c.id).toLowerCase() === q) ||
      (c.email && String(c.email).toLowerCase() === q)
  );
  if (!match) return null;
  const { email, ...publicCert } = match;
  return publicCert;
}

module.exports = { CERTIFICATES, findCertificate };
