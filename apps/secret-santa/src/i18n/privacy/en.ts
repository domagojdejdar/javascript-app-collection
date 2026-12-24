/** Read "Privacy notice" in CLAUDE.md before changing this */
export default {
  title: 'Privacy notice',
  free: {
    stored: {
      title: 'What is stored',
      text: 'The names, groups and draws you enter stay in this browser. They are not sent to us, and we cannot see them. You can delete them at any time in your browser’s settings.',
    },
    hosting: {
      title: 'Who gets data',
      text: 'This website is hosted on GitHub Pages. GitHub receives your network address (IP address) when you open it, as any website does.',
    },
  },
  full: {
    stored: {
      title: 'What is stored',
      text: 'For each list, we store the names and email addresses of the people in it, the groups, and the draws with who gives to whom. We use this only to draw names and to tell everyone their match. We also store the email addresses of the people who create draws. When someone signs in, we store the network address (IP address) to limit how often anyone can try. It is deleted when someone signs in a day or more later.',
    },
    access: {
      title: 'Who can see it',
      text: 'On this website, only the person who created a list can open it. The person who runs the website can also read the database. The website and its database run at Cloudflare. The link in an email contains the match, so Cloudflare receives it when the link is opened. Nobody gets the data for advertising.',
    },
    emails: {
      title: 'How emails are sent',
      text: 'Emails are sent with Gmail, so Google receives the address and the message. The name of the match is not readable in it, only encoded in the link. A copy stays in the mailbox the emails are sent from. Replies go to the person who created the draw.',
    },
    duration: {
      title: 'How long it is kept',
      text: 'A list stays until the person who created it deletes it or loses their access to this website. Draws keep a copy of the names and addresses from the day they were made, even if someone is removed from the list later. Older draws are deleted when there are more than the list keeps. Backups of the database can contain deleted data for some time.',
    },
    removal: {
      title: 'How to have your data corrected or deleted',
      text: 'Ask the person who organised your draw. They can change or remove your name and address, and delete the list with all its draws. You can reply to the email with your match to reach them.',
    },
  },
};
