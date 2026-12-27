import React from 'react';
import { AgriGisChatbot, AgriGisChatbotProps } from './AgriGisChatbot';

/**
 * RiceSsistantChat
 * The staff assistant. It opens from the button in the header.
 */
export const RiceSsistantChat: React.FC<AgriGisChatbotProps> = (props) => {
  return <AgriGisChatbot {...props} />;
};

export default RiceSsistantChat;
export * from './AgriGisChatbot';

