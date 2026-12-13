-- database/seed.sql — Initial Seed Data for IGNOU BLIS & MLIS Courses

INSERT INTO courses (programme, course_code, title_en, title_hi, course_type, credits) VALUES
-- BLIS (10 Courses)
('BLIS', 'BLI-221', 'Library, Information and Society', 'पुस्तकालय, सूचना और समाज', 'THEORY', 4),
('BLIS', 'BLI-222', 'Information Sources and Services', 'सूचना स्रोत और सेवाएं', 'THEORY', 4),
('BLIS', 'BLI-223', 'Organising and Managing Information', 'सूचना का संगठन और प्रबंधन', 'THEORY', 4),
('BLIS', 'BLI-224', 'ICT Fundamentals', 'सूचना एवं संचार प्रौद्योगिकी के मूल तत्व', 'PRACTICAL', 4),
('BLIS', 'BLI-225', 'Communication Skills', 'संचार कौशल', 'THEORY', 4),
('BLIS', 'BLIE-226', 'Management of Library and Information Centre', 'पुस्तकालय एवं सूचना केंद्र का प्रबंधन', 'THEORY', 4),
('BLIS', 'BLIE-227', 'Document Processing Practice', 'प्रलेख प्रसंस्करण अभ्यास', 'PRACTICAL', 4),
('BLIS', 'BLIE-228', 'Information Products and Services', 'सूचना उत्पाद और सेवाएं', 'THEORY', 4),
('BLIS', 'BLIE-229', 'ICT in Libraries', 'पुस्तकालयों में सूचना एवं संचार प्रौद्योगिकी', 'PRACTICAL', 4),
('BLIS', 'BLII-230', 'Internship / Practical Component', 'इंटर्नशिप / प्रायोगिक घटक', 'PROJECT', 4),

-- MLIS (Core, Project & Electives)
('MLIS', 'MLI-101', 'Information, Communication and Society', 'सूचना, संचार और समाज', 'THEORY', 4),
('MLIS', 'MLII-101', 'Information Sources, Systems and Services', 'सूचना स्रोत, प्रणालियाँ और सेवाएं', 'THEORY', 4),
('MLIS', 'MLI-102', 'Management of Library and Information Centres', 'पुस्तकालय एवं सूचना केंद्रों का प्रबंधन', 'THEORY', 4),
('MLIS', 'MLII-102', 'Information Processing and Retrieval', 'सूचना प्रसंस्करण और पुनर्प्राप्ति', 'THEORY', 4),
('MLIS', 'MLII-103', 'Fundamentals of Information Communication Technologies', 'सूचना संचार प्रौद्योगिकियों के मूल तत्व', 'THEORY', 4),
('MLIS', 'MLII-104', 'Information Communication Technologies: Applications', 'सूचना संचार प्रौद्योगिकियाँ: अनुप्रयोग', 'THEORY', 4),
('MLIS', 'MLIP-002', 'Project', 'परियोजना कार्य (प्रोजेक्ट)', 'PROJECT', 8),
('MLIS', 'MLIE-101', 'Preservation and Conservation of Library Materials', 'पुस्तकालय सामग्री का परिरक्षण और संरक्षण', 'THEORY', 4),
('MLIS', 'MLIE-102', 'Research Methodology', 'अनुसंधान प्रविधि', 'THEORY', 4),
('MLIS', 'MLIE-103', 'Academic Library System', 'शैक्षणिक पुस्तकालय प्रणाली', 'ELECTIVE', 4),
('MLIS', 'MLIE-104', 'Technical Writing', 'तकनीकी लेखन', 'ELECTIVE', 4),
('MLIS', 'MLIE-105', 'Informetrics and Scientometrics', 'सूचनामिति और विज्ञानमिति', 'ELECTIVE', 4),
('MLIS', 'MLIE-106', 'Public Library System and Services', 'सार्वजनिक पुस्तकालय प्रणाली और सेवाएं', 'ELECTIVE', 4)
ON CONFLICT (course_code) DO NOTHING;