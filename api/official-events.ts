import { ApiRequest, ApiResponse, sendError } from './_lib/http.js';
import { getRedis, KEYS } from './_lib/redis.js';
import {
    getOfficialStudentEventsFile,
    type OfficialStudentEventsFile,
} from '../src/domain/evaluations/officialStudentEvents.js';

export default async function handler(req: ApiRequest, res: ApiResponse) {
    // Seule une réponse valide se partage en cache : une erreur gardée 60 s durerait plus que la panne.
    res.setHeader('Cache-Control', 'no-store');
    try {
        if (req.method !== 'GET') return res.status(405).json({ error: 'Méthode non autorisée.' });
        const redis = await getRedis();
        const bulletin = (await redis.get<OfficialStudentEventsFile>(KEYS.adminOfficialEvents))
            ?? getOfficialStudentEventsFile();
        res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
        return res.status(200).json(bulletin);
    } catch (error) {
        sendError(res, error);
    }
}
