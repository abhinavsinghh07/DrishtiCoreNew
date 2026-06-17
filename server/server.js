const express = require('express');
const cors = require('cors');

const app = express();

app.use(cors());
app.use(express.json());

app.get('/', (req, res) => {
  res.send('DrishtiCore sync server is running');
});

app.post('/attendance/sync', (req, res) => {
  const logs = req.body.logs || [];

  console.log('Received attendance logs:', logs);

  res.status(200).json({
    confirmedLogIds: logs.map(log => log.log_id),
  });
});

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log(`Sync server running on port ${PORT}`);
});