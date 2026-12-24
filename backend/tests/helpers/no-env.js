const dotenv = require('dotenv');

dotenv.config = () => ({ parsed: {} });
process.env.JWT_SECRET ??= 'tasktide-test-secret';
