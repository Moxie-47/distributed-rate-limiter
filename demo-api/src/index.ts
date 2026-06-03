import express from 'express';
import cors from 'cors';
import apiRoutes from './routes/api';

const app  = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

app.use('/api', apiRoutes);

app.get('/health', (_, res) => res.json({ status: 'UP' }));

app.listen(PORT, () => {
    console.log(`[demo-api] Running on http://localhost:${PORT}`);
    console.log(`[demo-api] Rate limiter: ${process.env.RATE_LIMITER_URL || 'http://localhost:8080'}`);
});
