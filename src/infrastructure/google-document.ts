import { GoogleSpreadsheet } from 'google-spreadsheet';
import { JWT } from 'google-auth-library';
import environmentConfig from '../config/environment';

export const createDocument = (): GoogleSpreadsheet => {
  const serviceAccount = environmentConfig.googleServiceAccount();
  return new GoogleSpreadsheet(
    'REMOVED_SPREADSHEET_ID',
    new JWT({
      email: serviceAccount.client_email,
      key: serviceAccount.private_key,
      scopes: ['https://www.googleapis.com/auth/spreadsheets'],
    })
  );
};
